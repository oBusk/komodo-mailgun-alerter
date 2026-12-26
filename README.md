# komodo-mailgun-alerter

A [Komodo](https://komo.do/) custom alerter that forwards alerts as emails via [Mailgun](https://www.mailgun.com/).

## Environment Variables

| Variable          | Required | Description                                                                                                              |
| :---------------- | :------- | :----------------------------------------------------------------------------------------------------------------------- |
| `MAILGUN_API_KEY` | Yes      | Your Mailgun API key                                                                                                     |
| `MAILGUN_DOMAIN`  | Yes      | Your Mailgun sending domain (e.g. `mg.example.com`)                                                                      |
| `MAILGUN_FROM`    | Yes      | Sender address (e.g. `Komodo Alerts <alerts@mg.example.com>`)                                                            |
| `MAILGUN_URL`     | No       | Mailgun API base URL. Set to `https://api.eu.mailgun.net` for EU region                                                  |
| `KOMODO_URL`      | No       | Komodo dashboard URL. Adds a link in alert emails (e.g. `https://komodo.example.com`)                                    |
| `ALERTER_SECRET`  | No       | Secret required to send alerts, see [Security](#security). Unset means no authentication; set but empty refuses to start |
| `PORT`            | No       | HTTP port (default: `8080`)                                                                                              |

## Setup

### 1. Deploy the alerter

Create a Komodo **Stack** with this compose file (or use `compose.yaml` from this repo):

```yaml
services:
  komodo-mailgun-alerter:
    image: ghcr.io/obusk/komodo-mailgun-alerter:latest
    restart: unless-stopped
    env_file:
      - .env
    ports:
      - "8080:8080"
```

Add your environment variables in the Stack's **Environment** section:

```env
MAILGUN_API_KEY=[[MAILGUN_API_KEY]]
MAILGUN_DOMAIN=mg.example.com
MAILGUN_FROM=Komodo Alerts <alerts@mg.example.com>
# MAILGUN_URL=https://api.eu.mailgun.net
KOMODO_URL=https://komodo.example.com
# ALERTER_SECRET=[[ALERTER_SECRET]]
```

### 2. Create the alerter in Komodo

Create a new **Alerter** resource with endpoint type **Custom** and set the URL to the alerter's address:

```
http://<host>:8080/?to=recipient@example.com
```

Multiple recipients can be comma-separated:

```
http://<host>:8080/?to=alice@example.com,bob@example.com
```

Replace `<host>` with the IP or hostname of the machine running the alerter.

You can also override the Komodo host url

```
http://<host>:8080/?to=recipient@example.com&komodo_url=https://komodo.example.com
```

If `ALERTER_SECRET` is set, add it to the URL as the password. The username can be anything, for example `komodo`:

```
https://komodo:[[ALERTER_SECRET]]@alerter.example.com/?to=recipient@example.com
```

### Resource Sync

```toml
[[stack]]
name = "mailgun-alerter"
[stack.config]
repo = "https://github.com/oBusk/komodo-mailgun-alerter"
file_paths = ["compose.yaml"]
environment = """
# Recommended to use Komodo variables for secrets
  MAILGUN_API_KEY = [[MAILGUN_API_KEY]]
  MAILGUN_DOMAIN = mg.example.com
  MAILGUN_FROM = Komodo Alerts <alerts@mg.example.com>
  MAILGUN_URL = https://api.eu.mailgun.net
  KOMODO_URL = https://komodo.example.com
  ALERTER_SECRET = [[ALERTER_SECRET]]
"""

[[variable]]
name = "MAILGUN_API_KEY"
value = "your-mailgun-api-key"
is_secret = true

[[variable]]
name = "ALERTER_SECRET"
value = "your-alerter-secret" # openssl rand -hex 32
is_secret = true

[[alerter]]
name = "Mailgun"
[alerter.config]
[alerter.config.endpoint]
type = "Custom"
[alerter.config.endpoint.params]
url = "http://komodo:[[ALERTER_SECRET]]@<host>:8080/?to=recipient@example.com"
```

## Security

Without `ALERTER_SECRET`, anyone who can reach the port can send email from your Mailgun domain, to any recipient and with their own content. How to prevent that depends on where the alerter runs.

### Same Docker host as Komodo Core

Put the alerter on Komodo Core's Docker network and remove `ports:`, so that only containers on that network can reach it. The network name depends on your setup; find it with `docker network ls`.

```yaml
services:
  komodo-mailgun-alerter:
    image: ghcr.io/obusk/komodo-mailgun-alerter:latest
    restart: unless-stopped
    env_file:
      - .env
    networks:
      - komodo

networks:
  komodo:
    name: <komodo-network>
    external: true
```

The alerter URL is then `http://komodo-mailgun-alerter:8080/?to=recipient@example.com`.

### Different machines

Set `ALERTER_SECRET` and use it in the alerter URL. Generate it with `openssl rand -hex 32`; hex needs no escaping in the URL. In Komodo, store it as a secret variable.

Over plain HTTP, the secret can be read in transit, so also use one of:

- A private network such as Tailscale or WireGuard, with the port published only on that address, e.g. `"100.64.0.1:8080:8080"`.
- HTTPS through a reverse proxy, with the alerter's own port not reachable from outside.

`GET /` never requires the secret. It only returns a health status.

## Development

```sh
bun install
bun dev        # start with --watch
bun test
bun run typecheck
bun preview    # email template preview at http://localhost:3001
```

## License

[MIT](LICENSE) © [oBusk](https://github.com/oBusk)
