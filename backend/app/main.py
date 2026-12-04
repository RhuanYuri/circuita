from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.core.config import settings
from app.db.session import create_db_and_tables

from app.models.user import User
from app.models.maintenance_request import MaintenanceRequest
from app.models.equipment import Equipment
from app.models.equipment_request import (
    EquipmentRequest,
    EquipmentRequestStatusAudit,
)
from app.models.notification import Notification

from app.api.users import router as users_router
from app.api.auth import router as auth_router
from app.api.maintenance_requests import router as maintenance_requests_router
from app.api.equipments import router as equipment_router
from app.api.equipment_requests import router as equipment_requests_router
from app.api.notifications import router as notifications_router

# Criação da aplicação web
app = FastAPI(title=settings.app_name)


class StripApiPrefixMiddleware:
    """Remove o prefixo /api quando servido atrás de proxy reverso (ex.: Coolify/Traefik em dominio/api)."""

    def __init__(self, asgi_app):
        self.asgi_app = asgi_app

    async def __call__(self, scope, receive, send):
        if scope["type"] in ("http", "websocket"):
            path = scope.get("path", "")
            if path == "/api":
                scope = dict(scope, path="/", raw_path=b"/", root_path="/api")
            elif path.startswith("/api/"):
                new_path = path[4:]
                scope = dict(
                    scope,
                    path=new_path,
                    raw_path=new_path.encode("utf-8"),
                    root_path="/api",
                )
        await self.asgi_app(scope, receive, send)


# Liberação do frontend (local e produção)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "https://circuita.yottatecnologia.com",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(StripApiPrefixMiddleware)

app.mount("/static", StaticFiles(directory="app/static"), name="static")

# Quando a aplicação subir, cria as tabelas
@app.on_event("startup")
def on_startup():
    create_db_and_tables()

# Definição da rota GET
@app.get("/")

# Função que roda quando a rota é acessada
def root():
    return {"message": f"{settings.app_name} funcionando!"}

app.include_router(users_router) # Registro do router
app.include_router(auth_router)
app.include_router(maintenance_requests_router)
app.include_router(equipment_router)
app.include_router(equipment_requests_router)
app.include_router(notifications_router)