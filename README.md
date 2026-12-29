# komodo-mailgun-alerter

Emails alerts from [Komodo](https://komo.do/) via [Mailgun](https://www.mailgun.com/). An Alerter in Komodo sends its alerts to this service, the Mailgun alerter.

Versions 0.x are experimental: any minor version, such as 0.4 to 0.5, can have breaking changes. Use a tag like `:0.4` rather than `:latest`, and read the [release notes](https://github.com/oBusk/komodo-mailgun-alerter/releases) before you change it.

## Environment Variables

| Variable                 | Required | Description                                                                                                                    |
| :----------------------- | :------- | :----------------------------------------------------------------------------------------------------------------------------- |
| `MAILGUN_API_KEY`        | Yes      | Your Mailgun API key                                                                                                           |
| `MAILGUN_DOMAIN`         | Yes      | Your Mailgun sending domain (e.g. `mg.example.com`)                                                                            |
| `MAILGUN_FROM`           | Yes      | Sender address (e.g. `Komodo Alerts <alerts@mg.example.com>`)                                                                  |
| `MAILGUN_ALERTER_SECRET` | Yes      | Secret that Komodo sends in the Alerter URL. Not from Mailgun: generate with `openssl rand -hex 32`, see [Security](#security) |
| `MAILGUN_URL`            | No       | Mailgun API base URL. Set to `https://api.eu.mailgun.net` for EU region                                                        |
| `KOMODO_URL`             | No       | Komodo dashboard URL. Adds a link in alert emails (e.g. `https://komodo.example.com`)                                          |
| `PORT`                   | No       | HTTP port (default: `8080`)                                                                                                    |

The Mailgun alerter doesn't start if a required variable is missing, if the API key, a URL or the port is invalid, or if any value has a Komodo variable that wasn't filled in, such as `[[MAILGUN_API_KEY]]`. The container's log says which one.

### Secrets from files

From 0.5.0, the API key and the alerter secret can be read from files, such as [Docker secrets](https://docs.docker.com/compose/how-tos/use-secrets/). Set `MAILGUN_API_KEY_FILE` and `MAILGUN_ALERTER_SECRET_FILE` to the absolute paths of the files, and don't set `MAILGUN_API_KEY` and `MAILGUN_ALERTER_SECRET` as well. The Mailgun alerter doesn't start if both are set, or if a file can't be read or is empty. Whitespace and line breaks around the value are ignored.

```yaml
services:
  komodo-mailgun-alerter:
    image: ghcr.io/obusk/komodo-mailgun-alerter:0.5
    restart: unless-stopped
    environment:
      MAILGUN_API_KEY_FILE: /run/secrets/mailgun_api_key
      MAILGUN_ALERTER_SECRET_FILE: /run/secrets/mailgun_alerter_secret
      MAILGUN_DOMAIN: mg.example.com
      MAILGUN_FROM: Komodo Alerts <alerts@mg.example.com>
      # MAILGUN_URL: https://api.eu.mailgun.net
      KOMODO_URL: https://komodo.example.com
    secrets:
      - mailgun_api_key
      - mailgun_alerter_secret
    networks:
      - komodo

secrets:
  mailgun_api_key:
    file: /etc/komodo-mailgun-alerter/mailgun_api_key
  mailgun_alerter_secret:
    file: /etc/komodo-mailgun-alerter/mailgun_alerter_secret

networks:
  komodo:
    name: <komodo-network>
    external: true
```

The files are on the host, and must be readable by the container's user, which has uid 1000: `sudo chown 1000 <file> && sudo chmod 400 <file>`.

The Alerter URL in Komodo has the same secret, so `MAILGUN_ALERTER_SECRET` must still be a variable in Komodo.

## Setup

### 1. Deploy the Mailgun alerter

The image supports `linux/amd64` and, from 0.5.0, `linux/arm64`, such as a Raspberry Pi with a 64-bit OS.

Create a Komodo **Stack** with this compose file:

```yaml
services:
  komodo-mailgun-alerter:
    image: ghcr.io/obusk/komodo-mailgun-alerter:0.4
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

This puts the Mailgun alerter on Komodo Core's Docker network, so that only containers on that network can reach it. Replace `<komodo-network>` with the name of that network, which depends on your setup; find it with `docker network ls`.

If the Mailgun alerter runs on a different machine than Komodo Core, see [Different machines](#different-machines).

Add your environment variables in the Stack's **Environment** section:

```env
MAILGUN_API_KEY=[[MAILGUN_API_KEY]]
MAILGUN_DOMAIN=mg.example.com
MAILGUN_FROM=Komodo Alerts <alerts@mg.example.com>
MAILGUN_ALERTER_SECRET=[[MAILGUN_ALERTER_SECRET]]
# MAILGUN_URL=https://api.eu.mailgun.net
KOMODO_URL=https://komodo.example.com
```

From 0.5.0, the image has a health check, so Docker and Komodo show the container as unhealthy when the Mailgun alerter doesn't respond. It doesn't check that Mailgun works.

### 2. Create the Alerter in Komodo

Create a new **Alerter** resource with endpoint type **Custom** and set the URL to the Mailgun alerter's address, with `MAILGUN_ALERTER_SECRET` as the password:

```
http://komodo:[[MAILGUN_ALERTER_SECRET]]@komodo-mailgun-alerter:8080/?to=recipient@example.com
```

`[[MAILGUN_ALERTER_SECRET]]` is filled in from a Komodo variable. The username can be anything, for example `komodo`.

Multiple recipients can be comma-separated:

```
http://komodo:[[MAILGUN_ALERTER_SECRET]]@komodo-mailgun-alerter:8080/?to=alice@example.com,bob@example.com
```

Names and `+` addresses work as they are:

```
http://komodo:[[MAILGUN_ALERTER_SECRET]]@komodo-mailgun-alerter:8080/?to=Ops Team <ops+alerts@example.com>
```

You can also override the Komodo host url

```
http://komodo:[[MAILGUN_ALERTER_SECRET]]@komodo-mailgun-alerter:8080/?to=recipient@example.com&komodo_url=https://komodo.example.com
```

Then turn on **Enabled**. Komodo creates Alerters disabled, and the test alert is sent even when the Alerter is disabled, so a working test doesn't mean that real alerts are sent.

### Resource Sync

Create `MAILGUN_API_KEY` and `MAILGUN_ALERTER_SECRET` in Komodo first, as secret variables, and keep them out of the sync file. If your sync has `include_variables` on, it also manages variables: it overwrites their values with those in the file and, with `delete` or `managed` on, deletes the ones the file doesn't have.

```toml
[[stack]]
name = "mailgun-alerter"
[stack.config]
file_contents = """
services:
  komodo-mailgun-alerter:
    image: ghcr.io/obusk/komodo-mailgun-alerter:0.4
    restart: unless-stopped
    env_file:
      - .env
    networks:
      - komodo

networks:
  komodo:
    name: <komodo-network>
    external: true
"""
environment = """
  MAILGUN_API_KEY = [[MAILGUN_API_KEY]]
  MAILGUN_DOMAIN = mg.example.com
  MAILGUN_FROM = Komodo Alerts <alerts@mg.example.com>
  # MAILGUN_URL = https://api.eu.mailgun.net
  KOMODO_URL = https://komodo.example.com
  MAILGUN_ALERTER_SECRET = [[MAILGUN_ALERTER_SECRET]]
"""

[[alerter]]
name = "Mailgun"
[alerter.config]
enabled = true # default: false
[alerter.config.endpoint]
type = "Custom"
[alerter.config.endpoint.params]
url = "http://komodo:[[MAILGUN_ALERTER_SECRET]]@komodo-mailgun-alerter:8080/?to=recipient@example.com"
```

## Security

Anyone who can reach the port and knows `MAILGUN_ALERTER_SECRET` can send email from your Mailgun domain, to any recipient and with their own content. The Mailgun alerter doesn't start without the secret.

Generate it with `openssl rand -hex 32`; hex needs no escaping in the URL. In Komodo, store it as a secret variable. `GET /` doesn't require it, and only returns a health status.

### Different machines

If the Mailgun alerter doesn't share a Docker network with Komodo Core, remove both `networks:` sections from the compose file and publish the port instead. Over plain HTTP, the secret can be read in transit, so use one of:

- A private network such as Tailscale or WireGuard, with the port published only on that address:

  ```yaml
  ports:
    - "100.64.0.1:8080:8080"
  ```

  The Alerter URL is then `http://komodo:[[MAILGUN_ALERTER_SECRET]]@100.64.0.1:8080/?to=recipient@example.com`.

- HTTPS through a reverse proxy, with the Mailgun alerter's own port not reachable from outside. The Alerter URL is then e.g. `https://komodo:[[MAILGUN_ALERTER_SECRET]]@alerter.example.com/?to=recipient@example.com`.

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
