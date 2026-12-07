# AGBI website

Static site + Supabase. No build step.

- Public: `index.html` (one scrolling page), `register.html` (registration form for one program)
- Admin (not linked from the site): `/admin`, also one scrolling page
## 1. Supabase (once)

1. Create a project at supabase.com.
2. **SQL Editor** → paste all of `supabase/schema.sql` → Run.
3. **Authentication → Sign In / Providers**: turn **off** "Allow new users to sign up".
4. **Authentication → Users → Add user**: the teacher's email and password (tick auto-confirm).
5. **SQL Editor**, make that user an admin (use the teacher's email):

   ```sql
   insert into public.admins select id from auth.users where email = 'teacher@example.com';
   ```

6. **Project Settings → API**: copy the project URL and the **anon / publishable** key into `config.js`.
   Never use the `service_role` / secret key.

## 2. Vercel

Import the folder (or run `npx vercel --prod` inside it). Framework preset: **Other**. No build command.

## Run locally

```bash
python3 -m http.server 4178
```

Open http://localhost:4178 (admin: http://localhost:4178/admin/).

## Check the database rules

```bash
bash supabase/test.sh
```
