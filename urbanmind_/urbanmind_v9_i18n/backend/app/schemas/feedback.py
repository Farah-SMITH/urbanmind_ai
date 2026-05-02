from pydantic import BaseModel, field_validator
from typing import Optional
from datetime import datetime
from uuid import UUID


class FeedbackCreate(BaseModel):
    rating: int
    comment: Optional[str] = None
    resolved_satisfactorily: bool = True

    @field_validator("rating")
    @classmethod
    def rating_range(cls, v: int) -> int:
        if not 1 <= v <= 5:
            raise ValueError("Rating must be between 1 and 5")
        return v


class FeedbackOut(BaseModel):
    id: UUID
    report_id: UUID
    citizen_id: UUID
    rating: int
    comment: Optional[str] = None
    resolved_satisfactorily: bool
    created_at: datetime
    citizen_name: Optional[str] = None   # populated in router

    model_config = {"from_attributes": True}
