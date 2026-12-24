#!/usr/bin/env bash
# Posts Google's current public keys that the registry doesn't have yet. Safe to run as often as you like.
# Usage: scripts/post-keys.sh <stellar key name>
set -euo pipefail
cd "$(dirname "$0")/.."
key=${1:?usage: scripts/post-keys.sh <stellar key name>}
keys=$(node -p 'require("./deployments/testnet.json").google.keys')
call() { stellar contract invoke --network testnet --source-account "$key" --quiet --id "$keys" "$@" </dev/null; }

# The verifier only does RS256 with e = 65537, so a key of another kind is skipped, and said so.
curl -fsS https://www.googleapis.com/oauth2/v3/certs | node -e '
  for (const k of JSON.parse(require("fs").readFileSync(0)).keys) {
    if (k.kty === "RSA" && k.alg === "RS256" && k.e === "AQAB")
      console.log(Buffer.from(k.kid).toString("hex"), Buffer.from(k.n, "base64url").toString("hex"));
    else console.error("skipped", k.kid, k.kty, k.alg, k.e);
  }' |
    while read -r kid modulus; do
        name=$(printf %s "$kid" | xxd -r -p)
        if [ "$(call --send no -- entry --kid "$kid")" = null ]; then
            call -- post --kid "$kid" --modulus "$modulus"
            echo "posted $name"
        else
            echo "known  $name"
        fi
    done
