"""Exercise the real local Auth, PostgREST, PostgreSQL, Storage and Edge Runtime."""
import argparse
import hashlib
import json
import secrets
import subprocess
import uuid
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--gateway', default='http://127.0.0.1:18556')
    parser.add_argument('--keys', type=Path, required=True)
    parser.add_argument('--database-container', required=True)
    args = parser.parse_args()
    assert urlsplit(args.gateway).hostname in ('127.0.0.1', 'localhost')
    keys = json.loads(args.keys.read_text())
    origin = 'http://127.0.0.1:8056'

    def request(path, *, method='POST', data=None, token=None, headers=None, expected=200):
        if isinstance(data, dict):
            data = json.dumps(data).encode()
            content_type = 'application/json'
        else:
            content_type = 'image/png'
        request_headers = {'apikey': keys['anon'], 'Authorization': 'Bearer ' + (token or keys['anon']),
                           'Content-Type': content_type, 'Origin': origin, **(headers or {})}
        req = Request(args.gateway + path, data=data, method=method, headers=request_headers)
        try:
            response = urlopen(req, timeout=15)
        except HTTPError as error:
            response = error
        with response:
            assert response.status == expected, (path, response.status, expected, response.read()[:300])
            result = response.read()
            return json.loads(result) if result and 'application/json' in response.headers.get('Content-Type', '') else result

    accounts = {}
    for role in ('admin', 'instructor', 'activities_manager', 'business_development_manager', 'unassigned'):
        email = f'{role}-{uuid.uuid4().hex[:10]}@example.test'
        password = secrets.token_urlsafe(24)
        account = request('/auth/v1/admin/users', token=keys['service'],
                          data={'email': email, 'password': password, 'email_confirm': True})
        sign_in = request('/auth/v1/token?grant_type=password', data={'email': email, 'password': password})
        accounts[role] = (account['id'], sign_in['access_token'])
    def exec_sql(sql):
        subprocess.run(['docker','exec','-i',args.database_container,'psql','-qAt','-v','ON_ERROR_STOP=1','-U','postgres'],
                       input=sql, text=True, check=True, stdout=subprocess.DEVNULL)
    run_id = uuid.uuid4().hex[:12]
    for role,(uid,_) in accounts.items():
        uuid.UUID(uid)
        actual = 'instructor' if role == 'unassigned' else role
        emp = "'101'" if role == 'instructor' else "'103'" if role == 'unassigned' else 'null'
        permission = '{"manage_all_posters":"yes"}' if role == 'business_development_manager' else '{}'
        exec_sql(f"""insert into public.users(user_id, emp_id, auth_user_id, role, is_active, full_name, permissions)
            values ('{uid}', {emp}, '{uid}', '{actual}', true, '{role}-{run_id}', '{permission}');""")
    exec_sql(f"update public.activities set activity_manager='activities_manager-{run_id}' where row_id in ('space','premium-960'); "
             f"update public.contacts_instructors set direct_manager='activities_manager-{run_id}' where emp_id=101;")
    def rpc(action, program, token=None, **data):
        return request('/rest/v1/rpc/central_poster', token=token, data={'p_action':action,'p':{'program':program,**data}})
    def logo(action, token, program, **data):
        return request('/rest/v1/rpc/central_poster_school_logo',token=token,
                       data={'p_action':action,'p':{'program':program,**data}})
    admin = accounts['admin'][1]
    instructor = accounts['instructor'][1]
    manager = accounts['activities_manager'][1]
    unassigned = accounts['unassigned'][1]
    global_manager = accounts['business_development_manager'][1]
    assert len(rpc('manage','premium',admin)['activities']) == 2
    assert [a['id'] for a in rpc('manage','premium',manager)['activities']] == ['premium-960']
    assert len(rpc('manage','premium',instructor)['activities']) == 2
    assert not rpc('manage','premium',global_manager)['activities']
    assert len(rpc('manage','spacetech',global_manager)['activities']) == 1
    assert not rpc('manage','premium',unassigned)['activities']
    print('PASS Auth and live PostgREST authorization for four roles and unassigned instructor', flush=True)
    png = bytes.fromhex('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63606060f80f0001040100b51c0c020000000049454e44ae426082')
    digest=hashlib.sha256(png).hexdigest()
    def media(program, method, *, poster=None, school=None, session=None, token=None, expected=200):
        query={'program':program,'image':digest}
        if poster: query['id']=poster
        if school: query['schoolId']=school
        return request('/functions/v1/central-poster-media?'+urlencode(query), method=method, token=token,
                       data=png if method=='PUT' else None, expected=expected,
                       headers={'x-poster-session':session} if session else None)
    for program, activity in (('spacetech','space'),('premium','premium-960')):
        code = rpc('manage',program,instructor)['code']
        ticket, session = secrets.token_hex(32), secrets.token_hex(32)
        assert activity in [a['id'] for a in rpc('activities',program,code=code,ticket=ticket)['activities']]
        poster = rpc('create',program,activityId=activity,ticket=ticket,session=session,requestId=str(uuid.uuid4()),participants=[])
        pid = poster['id']
        other = 'premium' if program=='spacetech' else 'spacetech'
        assert rpc('load',other,id=pid,session=session)['error']=='denied'
        media(program,'PUT',poster=pid,session=session,expected=204)
        media(program,'PUT',school='1',token=admin,expected=204)
        assert logo('set',admin,program,schoolId='1',hash=digest)['saved']
        state={'values':{'poster-project':'Synthetic'},'media':{'main':digest}}
        assert rpc('save',program,id=pid,session=session,revision=0,state=state)['revision']==1
        assert media(program,'GET',poster=pid,session=session) == png
        assert media(program,'GET',poster=pid,school='1',session=session) == png
        media(other,'GET',poster=pid,session=session,expected=403)
        assert rpc('load',program,unassigned,id=pid)['error']=='denied'
        assert rpc('save',program,id=pid,session=session,revision=0,state={'values':{},'media':{}})['error']=='conflict'
        assert rpc('submit',program,id=pid,session=session,revision=1)['submittedAt']
        assert rpc('archive',program,admin,id=pid)['archived']
        assert not rpc('unarchive',program,admin,id=pid)['archived']
        assert rpc('load',program,id=pid,session=session)['error']=='denied'
        fresh = secrets.token_hex(32)
        assert rpc('resume',program,code=poster['code'],session=fresh)['id']==pid
        request('/rest/v1/rpc/central_poster_end_session',
                data={'program_slug':program,'poster_id':pid,'session_token':fresh},expected=204)
        assert rpc('load',program,id=pid,session=fresh)['error']=='denied'
        assert rpc('rotate',program,instructor,id=pid)['code']!=poster['code']
        assert rpc('resume',program,code=poster['code'],session=secrets.token_hex(32))['error']=='code'
        print(f'PASS {program}: real media and logo round trips, save, conflict, submission, archive, logout, rotation and program isolation',flush=True)
    exec_sql(f"update public.users set is_active=false where auth_user_id='{accounts['instructor'][0]}';")
    assert rpc('manage','premium',instructor)['error']=='denied'
    print('PASS active Auth JWT cannot bypass revoked Dashboard account',flush=True)


if __name__ == '__main__':
    main()
