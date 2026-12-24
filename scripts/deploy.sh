#!/usr/bin/env bash
# Puts every contract on testnet and writes deployments/testnet.json, also into the package. Then every poster runs `npm run post-keys`.
# Usage: scripts/deploy.sh <stellar key name>
# Needs, for example from .env:
#   GOOGLE_CLIENT_ID
#   GOOGLE_POSTERS    addresses that post Google's keys, separated by commas. Each one's key is on another machine.
#   GOOGLE_WARDEN     the address that can revoke a key. Its key is offline, and on none of those machines.
set -euo pipefail
cd "$(dirname "$0")/.."
key=${1:?usage: scripts/deploy.sh <stellar key name>}
for name in GOOGLE_CLIENT_ID GOOGLE_POSTERS GOOGLE_WARDEN; do
    [ -n "${!name:-}" ] || declare "$name=$(sed -n "s/^$name=//p" .env)"
    [ -n "${!name}" ] || { echo "$name is missing" >&2; exit 1; }
done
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
verifier_code=$(upload google_verifier)
directory_code=$(upload directory)

DAY=17280 XLM=10000000

# One set of contracts per Google: a key registry, a verifier for one client ID, and a directory of accounts.
realm() {
    local client_id=$1 posters=$2 warden=$3 delay=$4 shortest_wait=$5 highest_limit=$6 keys verifier directory
    keys=$(deploy google_keys --posters "[\"${posters//,/\",\"}\"]" --warden "$warden" --delay "$delay")
    verifier=$(deploy google_verifier --registry "$keys" --client_id "$(hex "$client_id")")
    directory=$(deploy directory --parts "{
        \"account_code\": \"$account_code\", \"guardian_code\": \"$guardian_code\",
        \"google_verifier\": \"$verifier\", \"passkey_verifier\": \"$passkey\",
        \"recovery_policy\": \"$recovery\", \"limit_policy\": \"$limit\", \"token\": \"$token\",
        \"shortest_wait\": $shortest_wait, \"highest_limit\": \"$highest_limit\" }")
    cat <<JSON
{
    "clientId": "$client_id",
    "directory": "$directory",
    "verifier": "$verifier",
    "keys": "$keys",
    "shortestWait": $shortest_wait,
    "highestLimit": "$highest_limit"
  }
JSON
}
# The real realm gives people a day to say no, and a day to notice a false key. The practice realm is for trying it out.
me=$(stellar keys address "$key")
google=$(realm "$GOOGLE_CLIENT_ID" "$GOOGLE_POSTERS" "$GOOGLE_WARDEN" 86400 $DAY $((1000 * XLM)))
practice=$(realm letmein-practice "$me" "$me" 0 12 $((1000 * XLM)))

# The practice key is public on purpose. See client/src/google.ts.
modulus=$(node -e 'import("./client/src/practice-key.ts").then((m) => console.log(Buffer.from(m.PRACTICE_KEY.n, "base64url").toString("hex")))')
stellar contract invoke "${net[@]}" --id "$(node -p "($practice).keys")" -- \
    post --poster "$me" --kid "$(hex practice-everyone-has-this-key)" --modulus "$modulus"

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
  "code": {
    "account": "$account_code",
    "guardian": "$guardian_code",
    "verifier": "$verifier_code",
    "directory": "$directory_code"
  },
  "google": $google,
  "practice": $practice
}
JSON
node scripts/write-testnet.ts
