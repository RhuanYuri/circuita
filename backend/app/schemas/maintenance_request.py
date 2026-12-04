from typing import Optional
from sqlmodel import SQLModel
from datetime import datetime

from app.models.enums import MaintenanceRequestStatus, EquipmentLocation


# Cria a solicitação
class MaintenanceRequestCreate(SQLModel):
    equipment_id: Optional[int] = None
    equipment_name: Optional[str] = None
    location: Optional[EquipmentLocation] = EquipmentLocation.LAB_ELETRONICA
    symptom_description: str
    sap_order: str


# Devolve na API
class MaintenanceRequestRead(SQLModel):
    id: int
    equipment_id: Optional[int] = None
    equipment_name: str
    location: EquipmentLocation = EquipmentLocation.LAB_ELETRONICA
    symptom_description: str
    sap_order: str
    status: MaintenanceRequestStatus
    requested_by_user: int
    requested_by_user_name: Optional[str]
    validated_by_user_id: Optional[int]
    validated_by_user_name: Optional[str]
    diagnosis: Optional[str]
    repair_status: Optional[str]
    cost_avoidance: Optional[float]
    created_at: datetime
    updated_at: datetime


# Cria a validação feita pelo ITF ou GESTOR_GEAD
class MaintenanceRequestValidate(SQLModel):
    status: MaintenanceRequestStatus


# Cria o update das informações técnicas feitas pelo ITF ou GESTOR_GEAD
class MaintenanceRequestTechnicalUpdate(SQLModel):
    diagnosis: Optional[str] = None
    repair_status: Optional[str] = None
    cost_avoidance: Optional[float] = None
    status: Optional[MaintenanceRequestStatus] = None
