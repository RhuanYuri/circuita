"""
Script idempotente de migração de esquema e seed inicial (LAB_ELETRONICA + GEAD).

Execução:
    cd circuita/backend
    PYTHONPATH=. .venv/bin/python -m app.db.seed
"""

from sqlalchemy import text
from sqlmodel import Session, select, SQLModel

from app.core.security import get_password_hash
from app.db.session import engine
from app.models.enums import (
    EquipmentLocation,
    EquipmentRequestStatus,
    EquipmentType,
    MaintenanceRequestStatus,
    UserArea,
    UserRole,
)
from app.models.equipment import Equipment
from app.models.equipment_request import EquipmentRequest, EquipmentRequestStatusAudit
from app.models.maintenance_request import MaintenanceRequest
from app.models.notification import Notification  # noqa: F401
from app.models.user import User


def migrate_schema_if_needed() -> None:
    """Garante novas colunas e valores de enum em bancos PostgreSQL já existentes."""
    SQLModel.metadata.create_all(engine)

    if engine.dialect.name != "postgresql":
        return

    with engine.connect() as conn:
        conn.execution_options(isolation_level="AUTOCOMMIT").execute(
            text("ALTER TYPE userarea ADD VALUE IF NOT EXISTS 'GEAD';")
        )

    with engine.begin() as conn:
        conn.execute(
            text(
                """
                ALTER TABLE maintenance_requests
                ADD COLUMN IF NOT EXISTS equipment_id INTEGER REFERENCES equipments(id);
                """
            )
        )
        conn.execute(
            text(
                """
                ALTER TABLE maintenance_requests
                ADD COLUMN IF NOT EXISTS location equipmentlocation NOT NULL DEFAULT 'LAB_ELETRONICA';
                """
            )
        )


def seed_database() -> None:
    migrate_schema_if_needed()

    with Session(engine) as session:
        # 1. Usuários iniciais (incluindo GESTOR_GEAD e TECNICO nativos da área GEAD)
        users_spec = [
            {
                "employee_id": "ADM001",
                "name": "Leonardo Ferreira",
                "email": "leonardo@circuita.com",
                "role": UserRole.ITF,
                "area": UserArea.ITF,
            },
            {
                "employee_id": "TEC002",
                "name": "Rhuan Yuri",
                "email": "rhuan@circuita.com",
                "role": UserRole.TECNICO,
                "area": UserArea.ITF,
            },
            {
                "employee_id": "GES003",
                "name": "Kauane Paixão",
                "email": "kauane@circuita.com",
                "role": UserRole.GESTOR_GEAD,
                "area": UserArea.GEAD,
            },
            {
                "employee_id": "OPE004",
                "name": "Amanda Caroline",
                "email": "amanda@circuita.com",
                "role": UserRole.OPERADOR,
                "area": UserArea.UTILIDADES,
            },
            {
                "employee_id": "GEAD005",
                "name": "Técnico GEAD",
                "email": "tecnico.gead@circuita.com",
                "role": UserRole.TECNICO,
                "area": UserArea.GEAD,
            },
        ]

        users_by_emp: dict[str, User] = {}
        for spec in users_spec:
            existing = session.exec(
                select(User).where(User.employee_id == spec["employee_id"])
            ).first()
            if existing:
                # Atualiza a área do GESTOR_GEAD caso estivesse em outra área legada
                if existing.role == UserRole.GESTOR_GEAD and existing.area != UserArea.GEAD:
                    existing.area = UserArea.GEAD
                    session.add(existing)
                users_by_emp[spec["employee_id"]] = existing
            else:
                new_user = User(
                    employee_id=spec["employee_id"],
                    name=spec["name"],
                    email=spec["email"],
                    hashed_password=get_password_hash("password123"),
                    role=spec["role"],
                    area=spec["area"],
                    is_active=True,
                )
                session.add(new_user)
                session.flush()
                users_by_emp[spec["employee_id"]] = new_user

        session.commit()

        itf_user = users_by_emp["ADM001"]
        gead_manager = users_by_emp["GES003"]
        operator_user = users_by_emp["OPE004"]

        # 2. Equipamentos do LAB_ELETRONICA e do GEAD (elétricos e mecânicos)
        equipments_spec = [
            {
                "name": "Fonte Sitop Power 5",
                "model": "6EP1333-2BA20",
                "manufacturer": "Siemens",
                "sap_code": "SAP-LAB-1001",
                "equipment_type": EquipmentType.ELETRONICO,
                "serial_number": "SN-LAB-001",
                "status": "DISPONÍVEL PARA USO",
                "quantity": 3,
                "location": EquipmentLocation.LAB_ELETRONICA,
                "owner_area": "ITF",
                "description": "Fonte chaveada 24Vdc 5A para bancada de eletrônica.",
                "created_by_user_id": itf_user.id,
            },
            {
                "name": "Motor Elétrico WEG W22 15CV",
                "model": "W22 IR3 Premium",
                "manufacturer": "WEG",
                "sap_code": "SAP-GEAD-2001",
                "equipment_type": EquipmentType.ELETRICO,
                "serial_number": "SN-GEAD-001",
                "status": "DISPONÍVEL PARA USO",
                "quantity": 4,
                "location": EquipmentLocation.GEAD,
                "owner_area": "GEAD",
                "description": "Motor trifásico de alta eficiência sob gestão do GEAD.",
                "created_by_user_id": gead_manager.id,
            },
            {
                "name": "Bomba Centrífuga KSB Meganorm",
                "model": "Meganorm 50-200",
                "manufacturer": "KSB",
                "sap_code": "SAP-GEAD-2002",
                "equipment_type": EquipmentType.MECANICO,
                "serial_number": "SN-GEAD-002",
                "status": "DISPONÍVEL PARA USO",
                "quantity": 2,
                "location": EquipmentLocation.GEAD,
                "owner_area": "GEAD",
                "description": "Bomba centrífuga mecânica de reserva para linha de utilidades.",
                "created_by_user_id": gead_manager.id,
            },
            {
                "name": "Redutor de Velocidade SEW",
                "model": "KF77 DRN100L4",
                "manufacturer": "SEW-Eurodrive",
                "sap_code": "SAP-GEAD-2003",
                "equipment_type": EquipmentType.MECANICO,
                "serial_number": "SN-GEAD-003",
                "status": "EM MANUTENÇÃO",
                "quantity": 0,
                "location": EquipmentLocation.GEAD,
                "owner_area": "GEAD",
                "description": "Motoredutor angular mecânico aguardando revisão de rolamentos.",
                "created_by_user_id": gead_manager.id,
            },
        ]

        equipments_by_sap: dict[str, Equipment] = {}
        for spec in equipments_spec:
            existing = session.exec(
                select(Equipment).where(Equipment.sap_code == spec["sap_code"])
            ).first()
            if existing:
                equipments_by_sap[spec["sap_code"]] = existing
            else:
                eq = Equipment(**spec)
                session.add(eq)
                session.flush()
                equipments_by_sap[spec["sap_code"]] = eq

        session.commit()

        # 3. Ordens de manutenção iniciais cobrindo LAB_ELETRONICA e GEAD
        maint_spec = [
            {
                "sap_order": "OS-SEED-LAB-001",
                "equipment": equipments_by_sap["SAP-LAB-1001"],
                "symptom_description": "Oscilação de tensão na saída 24Vdc sob carga nominal.",
                "status": MaintenanceRequestStatus.AGUARDANDO_VALIDACAO_ITF,
                "requested_by_user": operator_user.id,
            },
            {
                "sap_order": "OS-SEED-GEAD-001",
                "equipment": equipments_by_sap["SAP-GEAD-2001"],
                "symptom_description": "Superaquecimento no enrolamento do estator e vibração excessiva.",
                "status": MaintenanceRequestStatus.AGUARDANDO_VALIDACAO_ITF,
                "requested_by_user": operator_user.id,
            },
            {
                "sap_order": "OS-SEED-GEAD-002",
                "equipment": equipments_by_sap["SAP-GEAD-2002"],
                "symptom_description": "Vazamento no selo mecânico durante operação contínua.",
                "status": MaintenanceRequestStatus.FINALIZADA,
                "requested_by_user": operator_user.id,
                "validated_by_user_id": gead_manager.id,
                "diagnosis": "Desgaste severo do selo mecânico e rolamento dianteiro.",
                "repair_status": "Substituído selo mecânico e testado em bancada hidráulica.",
                "cost_avoidance": 2450.0,
            },
        ]

        for spec in maint_spec:
            existing = session.exec(
                select(MaintenanceRequest).where(
                    MaintenanceRequest.sap_order == spec["sap_order"]
                )
            ).first()
            if not existing:
                eq = spec["equipment"]
                mr = MaintenanceRequest(
                    equipment_id=eq.id,
                    equipment_name=eq.name,
                    location=eq.location,
                    symptom_description=spec["symptom_description"],
                    sap_order=spec["sap_order"],
                    status=spec["status"],
                    requested_by_user=spec["requested_by_user"],
                    validated_by_user_id=spec.get("validated_by_user_id"),
                    diagnosis=spec.get("diagnosis"),
                    repair_status=spec.get("repair_status"),
                    cost_avoidance=spec.get("cost_avoidance"),
                )
                session.add(mr)

        # 4. Solicitação de equipamento GEAD para teste imediato do GESTOR_GEAD
        gead_eq = equipments_by_sap["SAP-GEAD-2001"]
        existing_gead_req = session.exec(
            select(EquipmentRequest).where(
                EquipmentRequest.equipment_id == gead_eq.id,
                EquipmentRequest.location == EquipmentLocation.GEAD,
            )
        ).first()
        if not existing_gead_req:
            req = EquipmentRequest(
                equipment_id=gead_eq.id,
                requested_by_user_id=operator_user.id,
                requested_quantity=1,
                location=EquipmentLocation.GEAD,
                requested_area=UserArea.GEAD.value,
                justification="Reposição preventiva de motor na linha de bombeamento GEAD.",
                status=EquipmentRequestStatus.PENDENTE,
            )
            session.add(req)
            session.flush()
            session.add(
                EquipmentRequestStatusAudit(
                    equipment_request_id=req.id,
                    old_status=None,
                    new_status=EquipmentRequestStatus.PENDENTE,
                    changed_by_user_id=operator_user.id,
                    reason="Abertura inicial via seed GEAD",
                )
            )

        session.commit()
        print("Seed (LAB_ELETRONICA + GEAD) concluído com sucesso!")


if __name__ == "__main__":
    seed_database()
