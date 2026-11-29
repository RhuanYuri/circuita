from datetime import datetime, timezone
from typing import Optional

from sqlmodel import SQLModel, Field

from app.models.enums import EquipmentRequestStatus, EquipmentLocation


class EquipmentRequest(SQLModel, table=True):
    __tablename__ = "equipment_requests"

    id: Optional[int] = Field(default=None, primary_key=True)

    equipment_id: int = Field(foreign_key="equipments.id")
    requested_by_user_id: int = Field(foreign_key="users.id")
    validated_by_user_id: Optional[int] = Field(
        default=None, foreign_key="users.id"
    )

    withdrawn_by_user_id: Optional[int] = Field(
        default=None, foreign_key="users.id"
    )
    withdrawn_at: Optional[datetime] = None

    requested_quantity: int = Field(default=1)

    location: EquipmentLocation = Field(
        default=EquipmentLocation.LAB_ELETRONICA,
        index=True,
    )

    requested_area: str
    justification: str

    status: EquipmentRequestStatus = Field(
        default=EquipmentRequestStatus.PENDENTE
    )

    created_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc)
    )
    updated_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc)
    )


class EquipmentRequestStatusAudit(SQLModel, table=True):
    """
    Registra o historico das mudancas de status.
    A API permite inserir e consultar, mas nao editar ou excluir.
    """

    __tablename__ = "equipment_request_status_audit"

    id: Optional[int] = Field(default=None, primary_key=True)

    equipment_request_id: int = Field(
        foreign_key="equipment_requests.id",
        index=True,
    )

    old_status: Optional[EquipmentRequestStatus] = None
    new_status: EquipmentRequestStatus

    changed_by_user_id: int = Field(
        foreign_key="users.id"
    )

    reason: Optional[str] = None

    changed_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc),
        index=True,
    )