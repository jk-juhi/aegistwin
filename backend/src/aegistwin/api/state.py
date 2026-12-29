from __future__ import annotations

from fastapi import Request

from ..services.engine import Engine
from ..services.hub import Hub
from ..services.inference import ModelService


def get_engine(request: Request) -> Engine:
    return request.app.state.engine


def get_models(request: Request) -> ModelService:
    return request.app.state.models


def get_hub(request: Request) -> Hub:
    return request.app.state.hub
