#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
if [[ $(node -p 'process.versions.node.split(".")[0]') -lt 24 && -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]]; then
  source "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
  nvm use 24 --silent
fi
node --env-file-if-exists=.env --input-type=module -e '
import {appendFileSync,chmodSync} from "node:fs";
import {randomBytes} from "node:crypto";
if (!process.env.ZALO_SESSION_KEY) {
  if (process.env.NODE_ENV==="production") throw Error("Set ZALO_SESSION_KEY first");
  appendFileSync(".env","\nZALO_SESSION_KEY="+randomBytes(32).toString("base64")+"\n",{mode:0o600});
  chmodSync(".env",0o600);
}'
yarn --silent build
exec node --env-file=.env scripts/zalo-login.mjs "$@"
