import base64, hashlib, hmac, json, secrets, subprocess, time
from pathlib import Path
stage=Path('/tmp/poster-phase3-stack')
stage.mkdir(mode=0o700, exist_ok=True)
def docker(*args):
    return subprocess.run(['docker', *args], check=True, stdout=subprocess.DEVNULL)
def encode(x):
    return base64.urlsafe_b64encode(json.dumps(x,separators=(',',':')).encode()).rstrip(b'=')
secret=secrets.token_hex(32)
password=secrets.token_hex(24)
def jwt(role):
    body=encode({'alg':'HS256','typ':'JWT'})+b'.'+encode({'role':role,'iss':'supabase','exp':int(time.time())+86400})
    return (body+b'.'+base64.urlsafe_b64encode(hmac.digest(secret.encode(),body,'sha256')).rstrip(b'=')).decode()
anon=jwt('anon')
service=jwt('service_role')
def create(name,image,env, args=(), command=()):
    envfile=stage/(name+'.env')
    envfile.write_text(''.join(f'{k}={v}\n' for k,v in env.items()))
    envfile.chmod(0o600)
    docker('run','--rm','-d','--name','poster3-'+name,'--network','poster3-stage','--network-alias',name,'--env-file',str(envfile),*args,image,*command)
if subprocess.run(['docker','network','inspect','poster3-stage'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode:
    docker('network','create','poster3-stage')
create('db','postgres:17-alpine',{
 'POSTGRES_PASSWORD':password,'JWT_SECRET':secret,'JWT_EXP':'3600',
})
# The image's temporary bootstrap server listens only on its Unix socket.
# Wait for the permanent server before applying the fixture's roles.
for _ in range(60):
    if subprocess.run(['docker','exec','poster3-db','pg_isready','-h','127.0.0.1','-U','postgres'], stdout=subprocess.DEVNULL).returncode==0:break
    time.sleep(1)
else: raise RuntimeError('PostgreSQL startup timeout')
def uri(role):
    return f'postgres://{role}:{password}@db:5432/postgres'
roles=f"""
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role authenticator login noinherit password '{password}';
grant anon, authenticated, service_role to authenticator;
create role supabase_auth_admin login password '{password}';
create role supabase_storage_admin login password '{password}';
grant anon, authenticated, service_role to supabase_storage_admin;
create schema extensions;
create schema auth authorization supabase_auth_admin;
create schema storage authorization supabase_storage_admin;
grant create on database postgres to supabase_storage_admin, supabase_auth_admin;
grant usage on schema auth, storage to anon, authenticated, service_role, supabase_storage_admin;
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'sub')::uuid
$$;
alter function auth.uid() owner to supabase_auth_admin;
alter default privileges for role supabase_storage_admin in schema storage
  grant all on tables to anon, authenticated, service_role;
"""
subprocess.run(['docker','exec','-i','poster3-db','psql','-U','postgres','-v','ON_ERROR_STOP=1'],input=roles,text=True,check=True,stdout=subprocess.DEVNULL)
create('auth','supabase/gotrue:v2.177.0',{
 'GOTRUE_API_HOST':'0.0.0.0','GOTRUE_API_PORT':'9999','API_EXTERNAL_URL':'http://127.0.0.1:18556',
 'GOTRUE_DB_DRIVER':'postgres','GOTRUE_DB_DATABASE_URL':uri('supabase_auth_admin')+'?search_path=auth',
 'GOTRUE_SITE_URL':'http://127.0.0.1:8056','GOTRUE_JWT_SECRET':secret,'GOTRUE_JWT_ADMIN_ROLES':'service_role','GOTRUE_JWT_DEFAULT_GROUP_NAME':'authenticated','GOTRUE_JWT_AUD':'authenticated',
 'GOTRUE_EXTERNAL_EMAIL_ENABLED':'true','GOTRUE_MAILER_AUTOCONFIRM':'true','GOTRUE_DISABLE_SIGNUP':'true',
},('-p','127.0.0.1:18551:9999'))
create('rest','postgrest/postgrest:v12.2.12',{
 'PGRST_DB_URI':uri('authenticator'),'PGRST_DB_SCHEMAS':'public,storage',
 'PGRST_DB_ANON_ROLE':'anon','PGRST_JWT_SECRET':secret,
},('-p','127.0.0.1:18552:3000'))
create('storage','supabase/storage-api:v1.25.7',{
 'ANON_KEY':anon,'SERVICE_KEY':service,'POSTGREST_URL':'http://rest:3000','PGRST_JWT_SECRET':secret,
 'DATABASE_URL':uri('supabase_storage_admin'),'FILE_SIZE_LIMIT':'8388608','STORAGE_BACKEND':'file','FILE_STORAGE_BACKEND_PATH':'/var/lib/storage',
 'TENANT_ID':'stub','REGION':'stub','GLOBAL_S3_BUCKET':'stub','ENABLE_IMAGE_TRANSFORMATION':'false',
},('-p','127.0.0.1:18553:5000'))
(stage/'test.json').write_text(json.dumps({'anon':anon,'service':service}))
(stage/'test.json').chmod(0o600)
runtime = stage/'public-runtime.json'
runtime.write_text(json.dumps({'url': 'http://127.0.0.1:18556',
    'dashboardBridge': 'http://127.0.0.1:5173/central-poster-bridge.html', 'publishableKey': anon}))
runtime.chmod(0o600)
