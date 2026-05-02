from pydantic import BaseModel
from typing import Optional


class CategoryOut(BaseModel):
    id: int
    name: str
    description: Optional[str] = None
    base_priority_weight: int
    sla_hours: int
    agency: Optional[str] = None
    icon: Optional[str] = None

    model_config = {"from_attributes": True}


class CategoryCreate(BaseModel):
    name: str
    description: Optional[str] = None
    base_priority_weight: int = 5
    sla_hours: int = 48
    agency: Optional[str] = None
    icon: Optional[str] = "alert-circle"
