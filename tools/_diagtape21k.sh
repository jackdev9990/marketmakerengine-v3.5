#!/bin/bash
# 21k.4 diag: why does /api/tape hang through the landing vhost but stream through app.?
echo '--- landing vhost, /api/tape:'
curl -s --max-time 6 -o /dev/null -w '%{http_code} %{size_download} bytes\n' -H 'accept: text/event-stream' 'https://liquiditycharts.xyz/api/tape?symbol=BTCUSD&venue=bybit' || echo "rc=$?"
echo '--- app vhost, /api/tape:'
curl -s --max-time 6 -o /dev/null -w '%{http_code} %{size_download} bytes\n' -H 'accept: text/event-stream' 'https://app.liquiditycharts.xyz/api/tape?symbol=BTCUSD&venue=bybit' || echo "rc=$?"
echo '--- direct backend, Host: liquiditycharts.xyz:'
curl -s --max-time 6 -o /dev/null -w '%{http_code} %{size_download} bytes\n' -H 'accept: text/event-stream' -H 'Host: liquiditycharts.xyz' 'http://127.0.0.1:8081/api/tape?symbol=BTCUSD&venue=bybit' || echo "rc=$?"
echo '--- direct backend, Host: app.liquiditycharts.xyz:'
curl -s --max-time 6 -o /dev/null -w '%{http_code} %{size_download} bytes\n' -H 'accept: text/event-stream' -H 'Host: app.liquiditycharts.xyz' 'http://127.0.0.1:8081/api/tape?symbol=BTCUSD&venue=bybit' || echo "rc=$?"
echo '--- landing vhost, /api/dom (same regex family):'
curl -s --max-time 6 -o /dev/null -w '%{http_code} %{size_download} bytes\n' -H 'accept: text/event-stream' 'https://liquiditycharts.xyz/api/dom?venue=combined&coin=BTC' || echo "rc=$?"
