#!/usr/bin/env bash
# Puts the shared contracts and today's Google keys on testnet, and writes deployments/testnet.json.
# Usage: scripts/deploy.sh <stellar key name>     Needs GOOGLE_CLIENT_ID, for example from .env.
set -euo pipefail
cd "$(dirname "$0")/.."
key=${1:?usage: scripts/deploy.sh <stellar key name>}
[ -n "${GOOGLE_CLIENT_ID:-}" ] || GOOGLE_CLIENT_ID=$(sed -n 's/^GOOGLE_CLIENT_ID=//p' .env)
delay=${KEY_DELAY:-3600}
wasm=target/wasm32v1-none/release
net=(--network testnet --source-account "$key" --quiet)

stellar contract build --quiet
upload() { stellar contract upload "${net[@]}" --wasm "$wasm/$1.wasm"; }
deploy() { stellar contract deploy "${net[@]}" --wasm-hash "$1" -- "${@:2}"; }

declare -A code
for name in google_keys google_verifier google_guardian letmein_account \
    oz_webauthn_verifier oz_social_recovery_policy oz_spending_limit_policy; do
    code[$name]=$(upload $name)
done

webauthn=$(deploy "${code[oz_webauthn_verifier]}")
recovery=$(deploy "${code[oz_social_recovery_policy]}")
limit=$(deploy "${code[oz_spending_limit_policy]}")
keys=$(deploy "${code[google_keys]}" --admin "$key" --delay "$delay")
verifier=$(deploy "${code[google_verifier]}" --registry "$keys" --client_id "$(printf %s "$GOOGLE_CLIENT_ID" | xxd -p -c 999)")

# Google's own list. The registry checks that each key is 2048 bits, and the verifier only uses e = 65537.
curl -fsS https://www.googleapis.com/oauth2/v3/certs |
    python3 -c '
import base64, json, sys
for k in json.load(sys.stdin)["keys"]:
    assert (k["kty"], k["alg"], k["e"]) == ("RSA", "RS256", "AQAB"), k
    print(k["kid"].encode().hex(), base64.urlsafe_b64decode(k["n"] + "==").hex())' |
    while read -r kid modulus; do
        stellar contract invoke "${net[@]}" --id "$keys" -- post --kid "$kid" --modulus "$modulus" </dev/null
    done

mkdir -p deployments
cat >deployments/testnet.json <<JSON
{
  "network": "testnet",
  "rpc": "https://soroban-testnet.stellar.org",
  "passphrase": "Test SDF Network ; September 2015",
  "google_client_id": "$GOOGLE_CLIENT_ID",
  "google_keys": "$keys",
  "google_verifier": "$verifier",
  "webauthn_verifier": "$webauthn",
  "recovery_policy": "$recovery",
  "limit_policy": "$limit",
  "wasm": {
    "google_keys": "${code[google_keys]}",
    "google_verifier": "${code[google_verifier]}",
    "google_guardian": "${code[google_guardian]}",
    "letmein_account": "${code[letmein_account]}"
  }
}
JSON
cat deployments/testnet.json
