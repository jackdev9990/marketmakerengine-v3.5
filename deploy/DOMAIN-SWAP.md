# DOMAIN-SWAP.md - moving liquiditycharts.xyz to a new domain
#
# The domain name lives in exactly FOUR places. Nothing in the app hard-codes it: pages use
# relative URLs, the Node server is domain-blind, and the Windows launcher falls back to the
# plain domain automatically if the app. host does not resolve.
#
# 1) DNS (registrar / Cloudflare - wherever the zone lives)
#      A    <newdomain>          -> 167.233.80.114
#      A    app.<newdomain>      -> 167.233.80.114
#      A    www.<newdomain>      -> 167.233.80.114   (optional)
#    Wait for propagation:  Resolve-DnsName app.<newdomain>   (local) / dig on the VPS.
#
# 2) NGINX - two files, four lines:
#      /etc/nginx/sites-available/liquiditycharts        server_name lines (x2 blocks, plain+www)
#      /etc/nginx/sites-available/liquiditycharts-app    server_name line
#      sed -i 's/liquiditycharts\.xyz/<newdomain>/g' on both, then:
#      nginx -t && systemctl reload nginx
#
# 3) TLS - one certbot call per name:
#      certbot --nginx -d app.<newdomain> -n --agree-tos --redirect
#      certbot --nginx -d <newdomain> -d www.<newdomain> -n --agree-tos --redirect
#    (run certbot delete first if you want the old names out of the renewal set)
#
# 4) THE WINDOWS LAUNCHER embeds the app URL:
#      deploy/win-setup/Setup.cs  ->  APP_HOST / APP_URL / FALLBACK_URL (three consts at the top)
#      Rebuild (command in the file header) and re-upload to /opt/liquiditycharts/site/dl/.
#
# Then update this file, NEXT-SESSION.md and MEMORY.md with the new name. That is the whole move.
