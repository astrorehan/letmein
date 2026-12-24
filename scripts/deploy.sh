#!/usr/bin/env bash
# Puts every contract on testnet and writes deployments/testnet.json. Then run scripts/post-keys.sh.
# Usage: scripts/deploy.sh <stellar key name>     Needs GOOGLE_CLIENT_ID, for example from .env.
set -euo pipefail
cd "$(dirname "$0")/.."
key=${1:?usage: scripts/deploy.sh <stellar key name>}
[ -n "${GOOGLE_CLIENT_ID:-}" ] || GOOGLE_CLIENT_ID=$(sed -n 's/^GOOGLE_CLIENT_ID=//p' .env)
net=(--network testnet --source-account "$key" --quiet)

stellar contract build --quiet
upload() { stellar contract upload "${net[@]}" --wasm "target/wasm32v1-none/release/$1.wasm"; }
deploy() { stellar contract deploy "${net[@]}" --wasm-hash "$(upload "$1")" -- "${@:2}"; }
hex() { printf %s "$1" | xxd -p -c 999; }

token=$(stellar contract id asset --network testnet --asset native)
passkey=$(deploy oz_webauthn_verifier)
recovery=$(deploy oz_social_recovery_policy)
limit=$(deploy oz_spending_limit_policy)
account_code=$(upload letmein_account)
guardian_code=$(upload google_guardian)

# One set of contracts per Google: a key registry, a verifier for one client ID, and a directory of accounts.
realm() {
    local client_id=$1 delay=$2 keys verifier directory
    keys=$(deploy google_keys --admin "$key" --delay "$delay")
    verifier=$(deploy google_verifier --registry "$keys" --client_id "$(hex "$client_id")")
    directory=$(deploy directory --parts "{
        \"account_code\": \"$account_code\", \"guardian_code\": \"$guardian_code\",
        \"google_verifier\": \"$verifier\", \"passkey_verifier\": \"$passkey\",
        \"recovery_policy\": \"$recovery\", \"limit_policy\": \"$limit\", \"token\": \"$token\" }")
    cat <<JSON
{
    "clientId": "$client_id",
    "directory": "$directory",
    "verifier": "$verifier",
    "keys": "$keys"
  }
JSON
}
google=$(realm "$GOOGLE_CLIENT_ID" 3600)
practice=$(realm letmein-practice 0)

# The practice key is public on purpose. See client/src/google.ts.
modulus=$(node -p 'Buffer.from(require("./client/src/practice-key.json").n, "base64url").toString("hex")')
stellar contract invoke "${net[@]}" --id "$(node -p "($practice).keys")" -- \
    post --kid "$(hex practice-everyone-has-this-key)" --modulus "$modulus"

mkdir -p deployments
cat >deployments/testnet.json <<JSON
{
  "rpc": "https://soroban-testnet.stellar.org",
  "passphrase": "Test SDF Network ; September 2015",
  "explorer": "https://stellar.expert/explorer/testnet",
  "token": "$token",
  "passkeyVerifier": "$passkey",
  "recoveryPolicy": "$recovery",
  "limitPolicy": "$limit",
  "google": $google,
  "practice": $practice
}
JSON
