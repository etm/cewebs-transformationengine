# CEWebS Transformation Engine

Websites that consist of services: a static page that loads everything with Ajax, and the engine that asks the
services. This is also the description of how all parts of CEWebS work together:

| Gem                           | Port | What                                                              |
|-------------------------------|------|-------------------------------------------------------------------|
| `cewebs-transformationengine` | 9020 | websites                                                          |
| `cewebs-aman`                 | 9021 | subscribing to services, configuration of services and the engine |
| `cewebs-rman`                 | 9022 | reports of services, uses the data of the AMan                    |
| `cewebs-didaktiki`            | 9023 | wiki                                                              |
| `cewebs-servicesbase`         |      | contracts (riddl) and code that is used by all services           |
| `redel`                       |      | basic parser and HTML                                             |

## Installation

In the directory that contains all gems:

```sh
for d in redel cewebs-servicesbase cewebs-aman cewebs-rman cewebs-didaktiki cewebs-transformationengine; do
  (cd $d && rake install)
done
```

Every gem has one tool of the same name, that scaffolds a server with `new`. In the directory where the servers
should be:

```sh
cewebs-aman new aman
cewebs-rman new rman aman
cewebs-didaktiki new didaktiki
cewebs-transformationengine new engine
cewebs-aman service aman didaktiki               # the AMan offers the wiki

aman/aman start
rman/rman start
didaktiki/didaktiki start
engine/engine start
cewebs-transformationengine site engine /var/www/CEWebS $(cewebs-aman addkey aman)
```

`new` for a directory that already exists updates everything except its data and configuration. Port and other
options can be changed in a file next to the server, e.g. `engine/engine.conf` with `:port: 9120`.

## Websites

`cewebs-transformationengine site` creates a website and prints the password of its user `admin`.
`cewebs-transformationengine passwd engine /var/www/CEWebS admin` sets a new one, with `-r` it is removed. The
website consists of

* `index.html`, a link to the one of the engine. Replace it with a copy to change it for one website,
* `static` (icons, scripts, stylesheets), also a link,
* `CEWebSData` (configuration, users, sessions, cache), only for the engine.

Websites can be anywhere in the root of the web server (`sites` in `engine/data/engine.xml`), also inside of
each other. They can be moved, AMan is told when the website is opened for the first time. Do not copy them: a
copy uses the same services.

The web server serves the websites. Everything else only listens on localhost. One engine is enough for all
websites:

```nginx
location ^~ /CEWebSEngine/ {
  proxy_read_timeout 120s;
  proxy_set_header X-Forwarded-Proto $scheme;
  proxy_set_header X-Forwarded-Host $host;
  proxy_set_header X-Forwarded-Prefix /CEWebSEngine/;
  proxy_pass http://127.0.0.1:9020/;
}
location ~ /CEWebSData(/|$) { return 404; }
```

## Services on another server

On the server with the services:

```sh
cewebs-aman service aman didaktiki https://services.example.org/CEWebS   # once for every service
cewebs-aman addkey aman                                                  # for every website, prints the partner key
```

```nginx
location ^~ /CEWebS/aman/ { proxy_pass http://127.0.0.1:9021/; }
location ^~ /CEWebS/rman/ { proxy_pass http://127.0.0.1:9022/; }
location ^~ /CEWebS/wiki/ { proxy_pass http://127.0.0.1:9023/; }
```

On the server with the engine:

```sh
cewebs-transformationengine site engine /var/www/CEWebS <partner key> https://services.example.org/CEWebS
```

AMan and RMan have to be on the same server. AMan also has to reach the engine.

## License

GPL-3.0-or-later, see LICENSE.GPL. Bundled libraries, styles, and icons of others in `static` keep their own
licenses.
