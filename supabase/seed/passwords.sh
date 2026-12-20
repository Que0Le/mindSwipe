#!/usr/bin/env bash
# Gives every account with an email its password from ~/mindswipe-passwords.txt
# on the VPS, so the passwords stay the same when the data is loaded again.
# An account that isn't in the file yet gets a new random password, which is
# added to the file. Nothing is printed but counts. Run it after every seed
# that makes accounts (they all start with demo1234), from the laptop:
#
#   ssh vps4c8gb 'bash -s' < supabase/seed/passwords.sh
#
# The file: one account per line, "email  password" (letters and digits only),
# readable by its owner only. Another file: bash -s -- /path/to/file
set -euo pipefail
FILE=${1:-$HOME/mindswipe-passwords.txt}
# Not -i where nothing is piped in: over 'bash -s' it would read the rest of this script.
query() { docker exec supabase-db psql -qAt -v ON_ERROR_STOP=1 -U postgres -d postgres -c "$1" < /dev/null; }
run() { docker exec -i supabase-db psql -qAt -v ON_ERROR_STOP=1 -U postgres -d postgres; }

umask 077
touch "$FILE"
chmod 600 "$FILE"

# Read the accounts first: a failed lookup stops here (set -e), instead of an
# empty loop that reports "0 set".
emails=$(query "select email from auth.users where email is not null order by email")
if [ -z "$emails" ]; then
  echo "No accounts with an email: is School 1 loaded?" >&2
  exit 1
fi

kept=0
added=0
sql=""
for email in $emails; do
  pw=$(awk -v e="$email" '$1 == e { print $2; exit }' "$FILE")
  if [ -z "$pw" ]; then
    pw=$(openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | cut -c1-24)
    printf '%s  %s\n' "$email" "$pw" >> "$FILE"
    added=$((added + 1))
  else
    kept=$((kept + 1))
  fi
  if ! [[ $pw =~ ^[A-Za-z0-9]+$ && $email =~ ^[A-Za-z0-9._@+-]+$ ]]; then
    echo "Line for $email: the password may only have letters and digits." >&2
    exit 1
  fi
  sql+="update auth.users set encrypted_password = extensions.crypt('$pw', extensions.gen_salt('bf', 10)) where email = '$email';"$'\n'
done

if [ -n "$sql" ]; then
  printf 'begin;\n%scommit;\n' "$sql" | run > /dev/null
fi
echo "Passwords set: $kept from $FILE, $added new (added to the file)."
