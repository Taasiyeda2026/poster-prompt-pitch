"""Start the local HTTP gateway and Edge function in a shared network namespace."""
import json
import subprocess
from pathlib import Path

stage = Path('/tmp/poster-phase3-stack')
root = Path(__file__).resolve().parents[2]
keys = json.loads((stage/'test.json').read_text())

def docker(*args):
    subprocess.run(['docker', *args], check=True, stdout=subprocess.DEVNULL)

env = stage/'edge.env'
env.write_text('SUPABASE_URL=http://127.0.0.1:8080\nSUPABASE_ANON_KEY='+keys['anon']+
    '\nSUPABASE_SERVICE_ROLE_KEY='+keys['service']+'\nPOSTER_ALLOWED_ORIGINS=http://127.0.0.1:8056\n'
    'NO_PROXY=localhost,127.0.0.1\nno_proxy=localhost,127.0.0.1\n')
env.chmod(0o600)
docker('create','--name','poster3-gateway','--network','poster3-stage','--network-alias','gateway',
       '-p','127.0.0.1:18556:8080','nginx:1.27-alpine')
docker('cp',str(Path(__file__).with_name('gateway.conf')),'poster3-gateway:/etc/nginx/conf.d/default.conf')
# Run the pinned SpaceTech function separately, with its own storage bucket and RPC.
legacy = root/'spacetech-source/supabase/functions/poster-media'
docker('create','--name','poster3-legacy-edge','--network','poster3-stage','--env-file',str(env),
       '-e','SUPABASE_URL=http://gateway:8080','-e','NO_PROXY=gateway','-e','no_proxy=gateway',
       'denoland/deno:2.2.12','run','--allow-env','--allow-net=gateway:8080,0.0.0.0:8000','/legacy/index.ts')
docker('cp',str(legacy),'poster3-legacy-edge:/legacy')
docker('start','poster3-legacy-edge')
docker('start','poster3-gateway')
docker('create','--name','poster3-edge','--network','container:poster3-gateway','--env-file',str(env),
       'supabase/edge-runtime:v1.67.4','start','--main-service','/central')
docker('cp',str(root/'supabase/functions/central-poster-media'),'poster3-edge:/central')
docker('start','poster3-edge')
