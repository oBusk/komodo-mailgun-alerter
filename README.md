# komodo-mailgun-alerter

[![Image version](https://img.shields.io/github/v/release/oBusk/komodo-mailgun-alerter?label=ghcr.io&logo=docker&logoColor=white)](https://github.com/oBusk/komodo-mailgun-alerter/pkgs/container/komodo-mailgun-alerter)
[![CI](https://github.com/oBusk/komodo-mailgun-alerter/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/oBusk/komodo-mailgun-alerter/actions/workflows/ci.yml)

Emails alerts from [Komodo](https://komo.do/) via [Mailgun](https://www.mailgun.com/). An Alerter in Komodo sends its alerts to this service, the Mailgun alerter.

Versions 0.x are experimental: any minor version, such as 0.4 to 0.5, can have breaking changes. Use a tag like `:0.5` rather than `:latest`, and read the [release notes](https://github.com/oBusk/komodo-mailgun-alerter/releases) before you change it.

## Setup

Follow the two steps below, or use a [Resource Sync](#alternative-resource-sync) instead.

### 1. Deploy the Mailgun alerter

1. Generate a secret for the Mailgun alerter with `openssl rand -hex 32`.

2. In Komodo, create two secret variables: `MAILGUN_API_KEY` with your Mailgun API key, and `MAILGUN_ALERTER_SECRET` with the secret you generated.

3. Create a **Stack** with this compose file:

   ```yaml
   services:
     komodo-mailgun-alerter:
       image: ghcr.io/obusk/komodo-mailgun-alerter:0.5
       restart: unless-stopped
       # Defines the env inside the container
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

   # Compose takes the values from the Stack's Environment and puts them in the container as files in /run/secrets
   secrets:
     mailgun_api_key:
       environment: MAILGUN_API_KEY
     mailgun_alerter_secret:
       environment: MAILGUN_ALERTER_SECRET

   networks:
     komodo:
       name: <komodo-network>
       external: true
   ```

4. Change the values under the service's `environment:` to your own. See [Environment Variables](#environment-variables).

5. Replace `<komodo-network>` with the name of Komodo Core's Docker network, which you can find with `docker network ls`. Only containers on that network can reach the Mailgun alerter. If it runs on a different machine than Komodo Core, see [Different machines](#different-machines).

6. Add the secrets in the Stack's **Environment** section:

   ```env
   MAILGUN_API_KEY=[[MAILGUN_API_KEY]]
   MAILGUN_ALERTER_SECRET=[[MAILGUN_ALERTER_SECRET]]
   ```

7. Turn on **Force Recreate** in the Stack, so that a changed secret is used.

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

A name with a comma, or another special character such as `[` or `:`, needs quotes. Write a quote inside such a name as `\"`:

```
http://komodo:[[MAILGUN_ALERTER_SECRET]]@komodo-mailgun-alerter:8080/?to="Doe, Alice" <alice@example.com>,bob@example.com
```

Quotes don't help with `&`, `#` and `%`: write them as `%26`, `%23` and `%25`.

To link to a different Komodo dashboard than `KOMODO_URL`, add `komodo_url`:

```
http://komodo:[[MAILGUN_ALERTER_SECRET]]@komodo-mailgun-alerter:8080/?to=recipient@example.com&komodo_url=https://komodo.example.com
```

Then turn on **Enabled**. Komodo creates Alerters disabled, and the test alert is sent even when the Alerter is disabled, so a working test doesn't mean that real alerts are sent.

### Alternative: Resource Sync

Create the two secret variables from step 1 first, then replace the example values:

```toml
[[stack]]
name = "mailgun-alerter"
deploy = true # default: false
[stack.config]
server = "<your-server>"
force_recreate = true # To ensure changed secret is used
file_contents = """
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

# Compose takes the values from the Stack's Environment and puts them in the container as files in /run/secrets
secrets:
  mailgun_api_key:
    environment: MAILGUN_API_KEY
  mailgun_alerter_secret:
    environment: MAILGUN_ALERTER_SECRET

networks:
  komodo:
    name: <komodo-network>
    external: true
"""
environment = """
  MAILGUN_API_KEY = [[MAILGUN_API_KEY]]
  MAILGUN_ALERTER_SECRET = [[MAILGUN_ALERTER_SECRET]]
"""

[[alerter]]
name = "Mailgun"
[alerter.config]
enabled = true # default: false
[alerter.config.endpoint]
type = "Custom"
[alerter.config.endpoint.params]
# If a recipient has quotes, put ''' around the url instead of "
url = "http://komodo:[[MAILGUN_ALERTER_SECRET]]@komodo-mailgun-alerter:8080/?to=recipient@example.com"
```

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

`MAILGUN_API_KEY` and `MAILGUN_ALERTER_SECRET` can instead be read from a file, such as a Compose secret: set `MAILGUN_API_KEY_FILE` or `MAILGUN_ALERTER_SECRET_FILE` to its absolute path. Don't set both versions.

If a required setting is missing or invalid, or a Komodo variable such as `[[MAILGUN_API_KEY]]` wasn't filled in, the Mailgun alerter doesn't start. The container's log says which one.

## Image

The image supports `linux/amd64` and `linux/arm64`, such as a Raspberry Pi with a 64-bit OS.

It has a health check, so Docker and Komodo show the container as unhealthy when the Mailgun alerter doesn't respond. It doesn't check that Mailgun works.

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
bun run lint
bun run typecheck
bun run xss-scan  # finds unescaped text in the email template, needs Node.js 22 or later
bun preview    # email template preview at http://localhost:3001
```

Don't run the scanner, `kita-html`, directly. The `xss-scan` script turns off its check for updates, which can show your npm token to other users of the same machine.

## License

[MIT](LICENSE) © [oBusk](https://github.com/oBusk)
