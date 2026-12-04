import unittest
from fastapi import HTTPException
from sqlmodel import SQLModel, Session, create_engine

from app.api.equipment_requests import list_equipment_requests
from app.api.maintenance_requests import (
    create_maintenance_request,
    list_maintenance_requests,
    technical_update_maintenance_request,
    validate_maintenance_request,
)
from app.models.enums import (
    EquipmentLocation,
    EquipmentRequestStatus,
    EquipmentType,
    MaintenanceRequestStatus,
    UserArea,
    UserRole,
)
from app.models.equipment import Equipment
from app.models.equipment_request import EquipmentRequest
from app.models.maintenance_request import MaintenanceRequest
from app.models.notification import Notification  # noqa: F401
from app.models.user import User
from app.schemas.maintenance_request import (
    MaintenanceRequestCreate,
    MaintenanceRequestTechnicalUpdate,
    MaintenanceRequestValidate,
)


class GeadIntegrationGapsTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        SQLModel.metadata.create_all(self.engine)
        self.session = Session(self.engine)

        self.itf_user = User(
            employee_id="ITF100",
            name="Gestor ITF",
            email="itf@circuita.com",
            hashed_password="hash",
            role=UserRole.ITF,
            area=UserArea.ITF,
            is_active=True,
        )
        # Lacuna 2: cadastro nativo com UserArea.GEAD
        self.gead_manager = User(
            employee_id="GEAD100",
            name="Gestor GEAD",
            email="gead@circuita.com",
            hashed_password="hash",
            role=UserRole.GESTOR_GEAD,
            area=UserArea.GEAD,
            is_active=True,
        )
        self.operator_user = User(
            employee_id="OP100",
            name="Operador GEAD",
            email="op@circuita.com",
            hashed_password="hash",
            role=UserRole.OPERADOR,
            area=UserArea.GEAD,
            is_active=True,
        )
        self.session.add_all([self.itf_user, self.gead_manager, self.operator_user])
        self.session.commit()

        self.lab_eq = Equipment(
            name="Fonte Sitop Power 5",
            model="6EP",
            manufacturer="Siemens",
            sap_code="SAP-LAB-1",
            equipment_type=EquipmentType.ELETRONICO,
            serial_number="SN-LAB-1",
            status="DISPONÍVEL PARA USO",
            quantity=5,
            location=EquipmentLocation.LAB_ELETRONICA,
            owner_area="ITF",
            created_by_user_id=self.itf_user.id,
        )
        self.gead_eq = Equipment(
            name="Motor Elétrico WEG 5CV",
            model="W22",
            manufacturer="WEG",
            sap_code="SAP-GEAD-1",
            equipment_type=EquipmentType.ELETRICO,
            serial_number="SN-GEAD-1",
            status="DISPONÍVEL PARA USO",
            quantity=3,
            location=EquipmentLocation.GEAD,
            owner_area="GEAD",
            created_by_user_id=self.gead_manager.id,
        )
        self.session.add_all([self.lab_eq, self.gead_eq])
        self.session.commit()

    def tearDown(self):
        self.session.close()
        self.engine.dispose()

    def test_user_area_gead_is_supported(self):
        """Lacuna 2: UserArea deve suportar nativamente GEAD."""
        self.assertEqual(self.gead_manager.area, UserArea.GEAD)
        self.assertEqual(self.gead_manager.area.value, "GEAD")

    def test_maintenance_request_gead_lifecycle_and_permissions(self):
        """Lacuna 1: Manutenção vinculada ao GEAD pode ser validada e concluída pelo GESTOR_GEAD, mas LAB não."""
        # 1. Cria manutenção vinculada ao equipamento do GEAD
        gead_mr = create_maintenance_request(
            data=MaintenanceRequestCreate(
                equipment_id=self.gead_eq.id,
                symptom_description="Aquecimento no rolamento",
                sap_order="OS-GEAD-001",
            ),
            session=self.session,
            current_user=self.operator_user,
        )
        self.assertEqual(gead_mr["location"], EquipmentLocation.GEAD)
        self.assertEqual(gead_mr["equipment_name"], "Motor Elétrico WEG 5CV")

        # 2. Cria manutenção do LAB_ELETRONICA
        lab_mr = create_maintenance_request(
            data=MaintenanceRequestCreate(
                equipment_id=self.lab_eq.id,
                symptom_description="Sem saída 24V",
                sap_order="OS-LAB-001",
            ),
            session=self.session,
            current_user=self.operator_user,
        )
        self.assertEqual(lab_mr["location"], EquipmentLocation.LAB_ELETRONICA)

        # 3. GESTOR_GEAD vê apenas manutenções do GEAD na listagem
        gead_list = list_maintenance_requests(
            session=self.session,
            current_user=self.gead_manager,
        )
        self.assertEqual(len(gead_list), 1)
        self.assertEqual(gead_list[0]["id"], gead_mr["id"])

        # 4. GESTOR_GEAD consegue validar e atualizar tecnicamente ordem do GEAD
        validated = validate_maintenance_request(
            request_id=gead_mr["id"],
            data=MaintenanceRequestValidate(status=MaintenanceRequestStatus.VALIDADA),
            session=self.session,
            current_user=self.gead_manager,
        )
        self.assertEqual(validated["status"], MaintenanceRequestStatus.VALIDADA)

        updated = technical_update_maintenance_request(
            request_id=gead_mr["id"],
            data=MaintenanceRequestTechnicalUpdate(
                diagnosis="Troca de rolamento",
                repair_status="REPARADO",
                cost_avoidance=1800.0,
                status=MaintenanceRequestStatus.FINALIZADA,
            ),
            session=self.session,
            current_user=self.gead_manager,
        )
        self.assertEqual(updated["status"], MaintenanceRequestStatus.FINALIZADA)
        self.assertEqual(updated["cost_avoidance"], 1800.0)

        # 5. GESTOR_GEAD recebe 403 ao tentar validar ordem do LAB_ELETRONICA
        with self.assertRaises(HTTPException) as ctx:
            validate_maintenance_request(
                request_id=lab_mr["id"],
                data=MaintenanceRequestValidate(status=MaintenanceRequestStatus.VALIDADA),
                session=self.session,
                current_user=self.gead_manager,
            )
        self.assertEqual(ctx.exception.status_code, 403)

    def test_equipment_requests_list_auto_scope_for_gestor_gead(self):
        """Lacuna 4: GET /equipment-requests/ restringe automaticamente ao GEAD para GESTOR_GEAD."""
        req_lab = EquipmentRequest(
            equipment_id=self.lab_eq.id,
            requested_by_user_id=self.operator_user.id,
            requested_quantity=1,
            location=EquipmentLocation.LAB_ELETRONICA,
            requested_area=UserArea.ITF.value,
            justification="Teste bancada lab",
            status=EquipmentRequestStatus.PENDENTE,
        )
        req_gead = EquipmentRequest(
            equipment_id=self.gead_eq.id,
            requested_by_user_id=self.operator_user.id,
            requested_quantity=1,
            location=EquipmentLocation.GEAD,
            requested_area=UserArea.GEAD.value,
            justification="Reposição motor GEAD",
            status=EquipmentRequestStatus.PENDENTE,
        )
        self.session.add_all([req_lab, req_gead])
        self.session.commit()

        # GESTOR_GEAD recebe apenas pedidos do GEAD mesmo sem passar query param
        gead_visible = list_equipment_requests(
            location=None,
            session=self.session,
            current_user=self.gead_manager,
        )
        self.assertEqual(len(gead_visible), 1)
        self.assertEqual(gead_visible[0]["location"], EquipmentLocation.GEAD)

        # ITF vê todos sem filtro, ou filtra por localidade
        itf_all = list_equipment_requests(
            location=None,
            session=self.session,
            current_user=self.itf_user,
        )
        self.assertEqual(len(itf_all), 2)

        itf_lab_only = list_equipment_requests(
            location=EquipmentLocation.LAB_ELETRONICA,
            session=self.session,
            current_user=self.itf_user,
        )
        self.assertEqual(len(itf_lab_only), 1)
        self.assertEqual(itf_lab_only[0]["location"], EquipmentLocation.LAB_ELETRONICA)


if __name__ == "__main__":
    unittest.main()
