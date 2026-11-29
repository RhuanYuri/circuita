import os
import unittest

from fastapi import HTTPException
from sqlalchemy.pool import StaticPool
from sqlmodel import SQLModel, Session, create_engine, select

# Configuracoes isoladas para o ambiente de testes.
# Nenhuma operacao sera realizada no PostgreSQL real.
os.environ["DATABASE_URL"] = "sqlite://"
os.environ["SECRET_KEY"] = "chave-exclusiva-para-testes"

from app.api.equipment_requests import approve_equipment_request
from app.models.user import User
from app.models.equipment import Equipment
from app.models.equipment_request import (
    EquipmentRequest,
    EquipmentRequestStatusAudit,
)
from app.models.notification import Notification
from app.models.enums import (
    UserRole,
    UserArea,
    EquipmentLocation,
    EquipmentRequestStatus,
)


class TestEquipmentRequestApproval(unittest.TestCase):

    def setUp(self):
        # Banco SQLite temporario e isolado
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )

        SQLModel.metadata.create_all(self.engine)

        self.session = Session(self.engine)

        # Usuario ITF autorizado
        self.user = User(
            employee_id="TEST001",
            name="Usuario Teste ITF",
            email="teste-itf@example.com",
            hashed_password="senha_teste",
            role=UserRole.ITF,
            area=UserArea.ITF,
            is_active=True,
        )

        self.session.add(self.user)
        self.session.commit()
        self.session.refresh(self.user)

        # Equipamento com 10 unidades
        self.equipment = Equipment(
            name="Equipamento de Teste",
            model="Modelo Teste",
            status="DISPONIVEL",
            quantity=10,
            location=EquipmentLocation.LAB_ELETRONICA,
            created_by_user_id=self.user.id,
        )

        self.session.add(self.equipment)
        self.session.commit()
        self.session.refresh(self.equipment)

        # Solicitacao de 3 unidades
        self.request = EquipmentRequest(
            equipment_id=self.equipment.id,
            requested_by_user_id=self.user.id,
            requested_quantity=3,
            location=EquipmentLocation.LAB_ELETRONICA,
            requested_area="ITF",
            justification="Teste de aprovacao",
            status=EquipmentRequestStatus.PENDENTE,
        )

        self.session.add(self.request)
        self.session.commit()
        self.session.refresh(self.request)

    def tearDown(self):
        self.session.close()
        self.engine.dispose()

    def aprovar_solicitacao(self):
        return approve_equipment_request(
            request_id=self.request.id,
            session=self.session,
            current_user=self.user,
        )

    # TESTE 1 - APROVACAO SEM REDUCAO DE ESTOQUE
    def test_approval_does_not_reduce_stock(self):

        saldo_inicial = self.equipment.quantity

        resultado = self.aprovar_solicitacao()

        self.session.expire_all()

        equipment = self.session.get(
            Equipment,
            self.equipment.id,
        )

        request = self.session.get(
            EquipmentRequest,
            self.request.id,
        )

        self.assertEqual(
            resultado["status"],
            EquipmentRequestStatus.APROVADA,
        )

        self.assertEqual(
            request.status,
            EquipmentRequestStatus.APROVADA,
        )

        self.assertEqual(
            equipment.quantity,
            saldo_inicial,
            "A aprovacao nao pode reduzir o estoque.",
        )

        self.assertEqual(
            request.validated_by_user_id,
            self.user.id,
        )

    # TESTE 2 - IMPEDIR APROVACAO DUPLICADA
    def test_duplicate_approval_is_blocked(self):

        self.aprovar_solicitacao()

        with self.assertRaises(HTTPException) as erro:
            self.aprovar_solicitacao()

        self.assertEqual(
            erro.exception.status_code,
            400,
        )

        self.session.expire_all()

        request = self.session.get(
            EquipmentRequest,
            self.request.id,
        )

        equipment = self.session.get(
            Equipment,
            self.equipment.id,
        )

        self.assertEqual(
            request.status,
            EquipmentRequestStatus.APROVADA,
        )

        self.assertEqual(
            equipment.quantity,
            10,
        )

        # Apenas um registro de aprovacao na auditoria
        historico = self.session.exec(
            select(EquipmentRequestStatusAudit).where(
                EquipmentRequestStatusAudit.equipment_request_id
                == self.request.id
            )
        ).all()

        self.assertEqual(
            len(historico),
            1,
            "A aprovacao duplicada nao deve gerar nova auditoria.",
        )

        self.assertEqual(
            historico[0].new_status,
            EquipmentRequestStatus.APROVADA,
        )


if __name__ == "__main__":
    unittest.main()