from sqlalchemy import text

async def reconcile(session):
    """Report discrepancies only; never repairs balances or declares success."""
    issues = []
    for schema in ("bank_a", "bank_b"):
        rows = (await session.execute(text(f"""
            SELECT a.id, a.balance_paise, COALESCE(sum(CASE l.direction WHEN 'CREDIT' THEN l.amount_paise ELSE -l.amount_paise END),0) AS ledger
            FROM {schema}.accounts a LEFT JOIN {schema}.ledger_entries l ON l.account_id=a.id
            GROUP BY a.id, a.balance_paise HAVING a.balance_paise <> COALESCE(sum(CASE l.direction WHEN 'CREDIT' THEN l.amount_paise ELSE -l.amount_paise END),0)
        """))).all()
        issues.extend({"kind":"balance_ledger_mismatch","bank_schema":schema,"account_id":str(r[0]),"balance_paise":r[1],"ledger_paise":r[2]} for r in rows)
        missing = (await session.execute(text(f"""
            SELECT p.id FROM core.payments p WHERE p.status='COMPLETED' AND
            ((p.sender_account_id IN (SELECT id FROM {schema}.accounts) AND NOT EXISTS
              (SELECT 1 FROM {schema}.ledger_entries l WHERE l.transaction_id=p.id AND l.direction='DEBIT')) OR
             (p.recipient_account_id IN (SELECT id FROM {schema}.accounts) AND NOT EXISTS
              (SELECT 1 FROM {schema}.ledger_entries l WHERE l.transaction_id=p.id AND l.direction='CREDIT')))
        """))).all()
        issues.extend({"kind":"completed_payment_missing_ledger","bank_schema":schema,"payment_id":str(r[0])} for r in missing)
    return {"ok": not issues, "issues": issues}
