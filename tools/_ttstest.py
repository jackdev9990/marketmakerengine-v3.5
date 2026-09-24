import json, time, urllib.request, sys

port = sys.argv[1] if len(sys.argv) > 1 else "5002"
voice = sys.argv[2] if len(sys.argv) > 2 else "norman"

req = urllib.request.Request(
    f"http://127.0.0.1:{port}/synthesize",
    data=json.dumps({
        "text": "Breaking: the Fed holds rates steady, signaling higher for longer. Bitcoin falls three percent.",
        "voice": voice,
        "length_scale": 1,
    }).encode(),
    headers={"content-type": "application/json"},
)
t0 = time.time()
r = urllib.request.urlopen(req, timeout=120)
b = r.read()
print("ms:", int((time.time() - t0) * 1000), "bytes:", len(b), "head:", b[:4])
