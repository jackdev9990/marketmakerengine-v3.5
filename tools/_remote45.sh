echo "--- hub copies on the box ---"
grep -rl "Bid x ask" /opt/liquiditycharts --include="*.html" 2>/dev/null | head -5
echo "--- which hub copy has the new char ---"
grep -rl "Bid × ask" /opt/liquiditycharts --include="*.html" 2>/dev/null | head -5
echo "--- nginx roots ---"
grep -h "root " /etc/nginx/sites-enabled/* /etc/nginx/conf.d/*.conf 2>/dev/null | sort -u
cp -a /opt/liquiditycharts/deploy/site/index.html /opt/liquiditycharts/site/index.html
echo "--- served hub after sync ---"
curl -s http://127.0.0.1/ -H "Host: liquiditycharts.xyz" | grep -o "Bid . ask" | head -2
echo "--- full diff now ---"
diff /opt/liquiditycharts/deploy/site/index.html /opt/liquiditycharts/site/index.html && echo IDENTICAL
