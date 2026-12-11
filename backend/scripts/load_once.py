"""Small sequential API load sample; reports observed request rate."""
import asyncio, os, time
from urllib.request import Request, urlopen

async def main():
    url=os.environ.get("PAYNET_URL", "http://127.0.0.1:8000/api/v1/payments")
    token=os.environ["PAYNET_SESSION"]
    start=time.perf_counter()
    for i in range(int(os.getenv("COUNT", "20"))):
        req=Request(url, headers={"Cookie": f"paynet_session={token}"})
        await asyncio.to_thread(urlopen, req)
    elapsed=time.perf_counter()-start
    print({"requests": i+1, "elapsed_seconds": elapsed, "payments_per_second": (i+1)/elapsed})

if __name__ == "__main__": asyncio.run(main())
