import os
import unittest

from fastapi import HTTPException
from sqlalchemy.pool import StaticPool
from sqlmodel import SQLModel, Session, create_engine

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["SECRET_KEY"] = "chave-exclusiva-para-testes-autorizacao"

from app.api.equipment_requests import (
    can_manage_equipment_request,
    validate_equipment_request,
    approve_equipment_request,
    reject_equipment_request,
)
from app.models.user import User
from app.models.equipment import Equipment
from app.models.equipment_request import (
    EquipmentRequest,
    EquipmentRequestStatusAudit,
)
from app.models.enums import (
    UserRole,
    UserArea,
    EquipmentLocation,
    EquipmentRequestStatus,
)
from app.schemas.equipment_request import EquipmentRequestValidate


class TestEquipmentRequestAuthorization(unittest.TestCase):

    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        SQLModel.metadata.create_all(self.engine)
        self.session = Session(self.engine)

        # 1. Usuário ITF (Gerente geral/Laboratório)
        self.user_itf = User(
            employee_id="ITF001",
            name="Gestor ITF",
            email="itf@circuita.com",
            hashed_password="hash",
            role=UserRole.ITF,
            area=UserArea.ITF,
            is_active=True,
        )

        # 2. Usuário GESTOR_GEAD (Gestor setorial do GEAD)
        self.user_gead = User(
            employee_id="GEAD001",
            name="Gestor GEAD",
            email="gead@circuita.com",
            hashed_password="hash",
            role=UserRole.GESTOR_GEAD,
            area=UserArea.UTILIDADES,
            is_active=True,
        )

        # 3. Usuário Operador (Não gestor)
        self.user_operador = User(
            employee_id="OPE001",
            name="Operador de Campo",
            email="operador@circuita.com",
            hashed_password="hash",
            role=UserRole.OPERADOR,
            area=UserArea.FILTRACAO,
            is_active=True,
        )

        self.session.add_all([self.user_itf, self.user_gead, self.user_operador])
        self.session.commit()
        for u in [self.user_itf, self.user_gead, self.user_operador]:
            self.session.refresh(u)

        # Equipamento no Laboratório de Eletrônica
        self.equipment_lab = Equipment(
            name="Multímetro Digital Lab",
            model="Fluke 87V",
            status="DISPONIVEL",
            quantity=5,
            location=EquipmentLocation.LAB_ELETRONICA,
            created_by_user_id=self.user_itf.id,
        )

        # Equipamento no GEAD
        self.equipment_gead = Equipment(
            name="Calibrador de Pressão GEAD",
            model="Druck DPI 611",
            status="DISPONIVEL",
            quantity=3,
            location=EquipmentLocation.GEAD,
            created_by_user_id=self.user_gead.id,
        )

        self.session.add_all([self.equipment_lab, self.equipment_gead])
        self.session.commit()
        self.session.refresh(self.equipment_lab)
        self.session.refresh(self.equipment_gead)

        # Pedido para item do LAB
        self.req_lab = EquipmentRequest(
            equipment_id=self.equipment_lab.id,
            requested_by_user_id=self.user_operador.id,
            requested_quantity=1,
            location=EquipmentLocation.LAB_ELETRONICA,
            requested_area="FILTRACAO",
            justification="Manutenção preventiva no painel",
            status=EquipmentRequestStatus.PENDENTE,
        )

        # Pedido para item do GEAD
        self.req_gead = EquipmentRequest(
            equipment_id=self.equipment_gead.id,
            requested_by_user_id=self.user_operador.id,
            requested_quantity=1,
            location=EquipmentLocation.GEAD,
            requested_area="FILTRACAO",
            justification="Calibração de transmissores",
            status=EquipmentRequestStatus.PENDENTE,
        )

        self.session.add_all([self.req_lab, self.req_gead])
        self.session.commit()
        self.session.refresh(self.req_lab)
        self.session.refresh(self.req_gead)

    def tearDown(self):
        self.session.close()
        self.engine.dispose()

    # TESTE 1: ITF tem permissão para gerenciar pedidos de qualquer localização
    def test_itf_can_manage_any_location(self):
        self.assertTrue(can_manage_equipment_request(self.user_itf, self.req_lab))
        self.assertTrue(can_manage_equipment_request(self.user_itf, self.req_gead))

        res_lab = approve_equipment_request(
            request_id=self.req_lab.id,
            session=self.session,
            current_user=self.user_itf,
        )
        self.assertEqual(res_lab["status"], EquipmentRequestStatus.APROVADA)

    # TESTE 2: GESTOR_GEAD só pode gerenciar pedidos do GEAD
    def test_gead_manager_permissions(self):
        # Permitido no GEAD
        self.assertTrue(can_manage_equipment_request(self.user_gead, self.req_gead))
        res_gead = approve_equipment_request(
            request_id=self.req_gead.id,
            session=self.session,
            current_user=self.user_gead,
        )
        self.assertEqual(res_gead["status"], EquipmentRequestStatus.APROVADA)

        # Proibido no LAB_ELETRONICA (deve retornar 403)
        self.assertFalse(can_manage_equipment_request(self.user_gead, self.req_lab))
        with self.assertRaises(HTTPException) as ctx:
            validate_equipment_request(
                request_id=self.req_lab.id,
                data=EquipmentRequestValidate(status=EquipmentRequestStatus.APROVADA),
                session=self.session,
                current_user=self.user_gead,
            )
        self.assertEqual(ctx.exception.status_code, 403)

    # TESTE 3: Operador sem perfil de gestor não pode validar pedidos
    def test_operator_cannot_validate(self):
        self.assertFalse(can_manage_equipment_request(self.user_operador, self.req_lab))
        with self.assertRaises(HTTPException) as ctx:
            validate_equipment_request(
                request_id=self.req_lab.id,
                data=EquipmentRequestValidate(status=EquipmentRequestStatus.APROVADA),
                session=self.session,
                current_user=self.user_operador,
            )
        self.assertEqual(ctx.exception.status_code, 403)

    # TESTE 4: Rejeição exige justificativa técnica obrigatória (HTTP 422)
    def test_rejection_requires_justification(self):
        # Sem justificativa -> 422
        with self.assertRaises(HTTPException) as ctx:
            validate_equipment_request(
                request_id=self.req_lab.id,
                data=EquipmentRequestValidate(
                    status=EquipmentRequestStatus.REJEITADA,
                    justification="",
                ),
                session=self.session,
                current_user=self.user_itf,
            )
        self.assertEqual(ctx.exception.status_code, 422)

        # Com justificativa válida -> Sucesso
        res = reject_equipment_request(
            request_id=self.req_lab.id,
            justification="Equipamento indisponível para empréstimo externo",
            session=self.session,
            current_user=self.user_itf,
        )
        self.assertEqual(res["status"], EquipmentRequestStatus.REJEITADA)


if __name__ == "__main__":
    unittest.main()
