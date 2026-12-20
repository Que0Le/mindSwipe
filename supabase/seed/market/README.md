# Marketplace demo (School 1)

Needs migration 0038 and the School 1 seed (with `exam9` and `demo`).

1. The staff account "mindSwipe Support" (support@mindswipe.demo, demo1234):

       ssh dev1-u26 'docker exec -i supabase-db psql -U postgres -d postgres' < supabase/seed/market/support.sql

2. Listings, purchases, one bought list handed out to 9B, one report:

       node supabase/seed/market/seed.mjs | ssh dev1-u26 'docker exec -i supabase-db psql -q -v ON_ERROR_STOP=1 -U postgres -d postgres'

   SQL that calls the app's own functions as each teacher, in one
   transaction: no passwords. Run again: skips what is there. On the VPS the
   same with `ssh vps4c8gb`; after step 1 there, run
   `ssh vps4c8gb 'bash -s' < supabase/seed/passwords.sh` (the new account
   gets a password, kept from then on).
