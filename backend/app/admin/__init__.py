from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from app.reliability.reconciliation import reconcile

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])

# Integration hook: foundation can provide these dependencies without coupling this package to identity internals.
async def admin_context():
    raise HTTPException(503, "admin dependencies unavailable")

@router.get("/reconciliation")
async def reconciliation(ctx=Depends(admin_context)):
    if ctx.user.role != "admin": raise HTTPException(403, "admin required")
    return await reconcile(ctx.session)

@router.get("/metrics")
async def metrics(ctx=Depends(admin_context)):
    if ctx.user.role != "admin": raise HTTPException(403, "admin required")
    rows=(await ctx.session.execute(text("SELECT status,count(*) FROM core.payments GROUP BY status"))).all()
    return {"counts_by_status": dict(rows), "completed_duration_ms": None, "failure_rate": None, "payments_per_second": None}
