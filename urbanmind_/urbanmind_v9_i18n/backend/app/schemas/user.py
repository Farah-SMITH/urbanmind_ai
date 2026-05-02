from pydantic import BaseModel, EmailStr, field_validator, model_validator
from typing import Optional
from datetime import datetime
from uuid import UUID
from app.models.user import UserRole


class UserCreate(BaseModel):
    """
    Register payload. Frontend sends: { name, email, password, role }
    We also accept full_name as an alias in case old clients send it.
    """
    name: Optional[str] = None
    full_name: Optional[str] = None   # alias accepted from older form builds
    email: EmailStr
    password: str
    role: UserRole = UserRole.citizen
    phone: Optional[str] = None

    @model_validator(mode="after")
    def resolve_name(self) -> "UserCreate":
        # Accept either 'name' or 'full_name'; prefer 'name'
        if not self.name and self.full_name:
            self.name = self.full_name
        if not self.name:
            raise ValueError("name (or full_name) is required")
        return self

    @field_validator("password")
    @classmethod
    def password_min_length(cls, v: str) -> str:
        if len(v) < 6:
            raise ValueError("Password must be at least 6 characters")
        return v


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    id: UUID
    name: str
    email: str
    role: UserRole
    phone: Optional[str] = None
    is_active: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut
