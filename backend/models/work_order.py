from pydantic import BaseModel, Field
from typing import Optional

class WorkOrderRequest(BaseModel):
    """Request model for creating a new maintenance work order."""
    fault_type: str = Field(..., description="The detected fault to be repaired")
    description: str = Field(..., description="Detailed description or AI recommendation")
    priority: str = Field("HIGH", description="Priority level: LOW, MEDIUM, HIGH, CRITICAL")
    assigned_to: Optional[str] = Field("Engineering Team", description="Department or individual")
    
class WorkOrderResponse(BaseModel):
    """Response model after creating a work order."""
    ticket_id: str
    status: str
    message: str
