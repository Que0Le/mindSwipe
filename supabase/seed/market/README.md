# Marketplace demo (School 1)

Needs migration 0038 and the School 1 seed (with `exam9` and `demo`).

1. The staff account "mindSwipe Support" (support@mindswipe.demo, demo1234):

       ssh dev1-u26 'docker exec -i supabase-db psql -U postgres -d postgres' < supabase/seed/market/support.sql

2. Listings, purchases, one bought list handed out to 9B, one report:

       node supabase/seed/market/seed.mjs

   Through the app's own calls, as the teachers. Run again: skips what is there.
   On the VPS: `SUPABASE_URL`, `SUPABASE_KEY` and `PASSWORDS_FILE`, a copy of
   `~/mindswipe-passwords.txt` from the VPS ([passwords.mjs](../passwords.mjs)).
   After step 1 there, run `ssh vps4c8gb 'bash -s' < supabase/seed/passwords.sh`
   (the new account gets a password, kept from then on).
