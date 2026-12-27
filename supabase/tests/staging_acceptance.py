"""Exercise the real local Auth, PostgREST, PostgreSQL, Storage and Edge Runtime."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import secrets
import subprocess
import uuid
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--gateway', default='http://127.0.0.1:18556')
    parser.add_argument('--keys', type=Path, required=True)
    parser.add_argument('--database-container', required=True)
    args = parser.parse_args()
    if args.gateway != 'http://127.0.0.1:18556' or args.database_container != 'poster3-db':
        parser.error('This suite requires the dedicated local poster staging gateway and database')
    database_network = subprocess.check_output(
        ['docker', 'inspect', '--format', '{{.HostConfig.NetworkMode}}', args.database_container], text=True)
    if database_network.strip() != 'poster3-stage':
        parser.error('The database is outside the dedicated poster staging network')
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
    # These programs are enabled in production. Reproduce their rollout in the disposable database.
    exec_sql("update central_poster_private.program_rollout set cloud_enabled=true where program in ('premium','spacetech');")
    admin_scope = rpc('manage','premium',admin)
    assert len(admin_scope.get('activities', [])) == 2, admin_scope
    assert [a['id'] for a in rpc('manage','premium',manager)['activities']] == ['premium-960']
    assert len(rpc('manage','premium',instructor)['activities']) == 2
    assert not rpc('manage','premium',global_manager)['activities']
    assert len(rpc('manage','spacetech',global_manager)['activities']) == 1
    assert not rpc('manage','premium',unassigned)['activities']
    print('PASS Auth and live PostgREST authorization for four roles and unassigned instructor', flush=True)
    png = bytes.fromhex('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63606060f80f0001040100b51c0c020000000049454e44ae426082')
    digest=hashlib.sha256(png).hexdigest()
    shared_logo_query = urlencode({'program':'all', 'schoolId':'1', 'image':digest, 'shared':'1'})
    request('/functions/v1/central-poster-media?' + shared_logo_query,
            method='PUT', data=png, token=admin, expected=204)
    assert request('/rest/v1/rpc/poster_shared_school_logo', token=admin, data={
        'p_action':'set', 'p':{'program':'all', 'schoolId':'1', 'hash':digest}
    })['saved']

    def media(program, method, *, poster=None, school=None, session=None, token=None, expected=200):
        query={'program':program,'image':digest}
        if poster: query['id']=poster
        if school: query['schoolId']=school
        return request('/functions/v1/central-poster-media?'+urlencode(query), method=method, token=token,
                       data=png if method=='PUT' else None, expected=expected,
                       headers={'x-poster-session':session} if session else None)
    exec_sql("""insert into public.activities(row_id,emp_id,school,grade,class_group,gefen_number,activity_season,school_id)
      values ('qa-ro','101','Fixture','4','R','46091','school_2027',1),('qa-be','101','Fixture','4','E','6089','school_2027',1),('qa-bm','101','Fixture','7','M','53828','school_2027',1),
             ('qa-ai','101','Fixture','7','AI','9545','school_2027',1),
             ('qa-ai-previous','101','Fixture','7','Old','9545','school_2026',1),
             ('qa-applied','101','Fixture','7','Applied','53819','school_2027',1),
             ('qa-applied-previous','101','Fixture','7','Old','53819','school_2026',1)
      on conflict(row_id) do nothing;
      update public.activities set activity_manager=(select activity_manager from public.activities where row_id='premium-960')
      where row_id in ('qa-ai','qa-applied','qa-be');
      update central_poster_private.program_rollout set modules=jsonb_set(modules,'{prompt}','true') where program='biomimicry-elementary';
      update central_poster_private.program_rollout set cloud_enabled=true, modules=jsonb_set(modules,'{poster}','true') where program in ('rokhim-olam','biomimicry-elementary','biomimicry-middle');""")
    instructor_codes = set()
    detail_ids = {}
    for program, activity in (('spacetech','space'),('premium','premium-960'),('rokhim-olam','qa-ro'),('biomimicry-elementary','qa-be'),('biomimicry-middle','qa-bm'),('artificial-intelligence','qa-ai'),('applied-ai','qa-applied')):
        code = rpc('manage',program,instructor)['code']
        instructor_codes.add(code)
        ticket, session = secrets.token_hex(32), secrets.token_hex(32)
        listed_items = rpc('activities',program,code=code,ticket=ticket)['activities']
        listed = [a['id'] for a in listed_items]
        assert activity in listed
        if program in ('artificial-intelligence', 'applied-ai'):
            assert set(listed) == {'qa-ai', 'qa-applied'}
            by_id = {a['id']: a['program'] for a in listed_items}
            assert by_id == {'qa-ai': 'artificial-intelligence', 'qa-applied': 'applied-ai'}
            assert [a['id'] for a in rpc('manage', program, manager)['activities']] == [activity]
            assert [a['id'] for a in rpc('manage', program, admin)['activities']] == [activity]
        poster = rpc('create',program,activityId=activity,ticket=ticket,session=session,requestId=str(uuid.uuid4()),participants=[])
        pid = poster['id']
        if program in ('artificial-intelligence', 'applied-ai'):
            other_ai = 'applied-ai' if program == 'artificial-intelligence' else 'artificial-intelligence'
            other_activity = 'qa-applied' if program == 'artificial-intelligence' else 'qa-ai'
            assert rpc('load', other_ai, id=pid, session=session)['error'] == 'denied'
            cross_resumed = rpc('resume', other_ai, code=poster['code'], session=secrets.token_hex(32))
            assert cross_resumed['id'] == pid and cross_resumed['program'] == program
            assert rpc('resume', 'premium', code=poster['code'], session=secrets.token_hex(32))['error'] == 'code'
            assert rpc('staff_create', program, instructor, activityId=other_activity, ticket=secrets.token_hex(32),
                       session=secrets.token_hex(32), requestId=str(uuid.uuid4()), participants=[])['error'] == 'denied'
            fresh_ticket = secrets.token_hex(32)
            staff_created = rpc('staff_create', program, instructor, activityId=activity, ticket=fresh_ticket,
                                session=secrets.token_hex(32), requestId=str(uuid.uuid4()), participants=[])
            assert staff_created.get('id'), staff_created.get('error')
            entry = rpc('entry_link', program, instructor, id=pid)
            assert len(entry['pin']) == 4 and entry['pin'].isdecimal()
            assert rpc('resume_short', program, id=pid, code=entry['pin'], entryKey=entry['entryKey'],
                       session=secrets.token_hex(32))['id'] == pid
        other = 'premium' if program=='spacetech' else 'spacetech'
        assert rpc('load',other,id=pid,session=session)['error']=='denied'
        media(program,'PUT',poster=pid,session=session,expected=204)
        media(program,'PUT',school='1',token=admin,expected=204)
        assert logo('set',admin,program,schoolId='1',hash=digest)['saved']
        state={'values':{'poster-project':'Synthetic'},'media':{'main':digest}}
        if program == 'applied-ai':
            detail_ids[program] = pid
            state.update(posterName='Poster alpha', groupName='Group beta')
        second_session = secrets.token_hex(32)
        assert rpc('resume',program,code=poster['code'],session=second_session)['id']==pid
        def save(args):
            session_token, title = args
            return rpc('save',program,id=pid,session=session_token,revision=0,state={**state,'values':{'poster-project':title}})
        with ThreadPoolExecutor(2) as pool:
            results = list(pool.map(save, [(session,'First'),(second_session,'Second')]))
        assert sorted(result.get('error','saved') for result in results)==['conflict','saved'], results
        winner = 'First' if results[0].get('revision')==1 else 'Second'
        assert rpc('load',program,id=pid,session=second_session)['state']['values']['poster-project']==winner
        if program == 'applied-ai':
            expected_state = {**state, 'values': {'poster-project': winner}}
            assert rpc('load', program, manager, id=pid)['state'] == expected_state
            assert media(program,'GET',poster=pid,token=manager) == png
            media(program,'GET',poster=pid,token=unassigned,expected=403)
        assert media(program,'GET',poster=pid,session=session) == png
        assert media(program,'GET',poster=pid,school='1',session=session) == png
        media(other,'GET',poster=pid,session=session,expected=403)
        if program in ('artificial-intelligence', 'applied-ai'):
            media(other_ai,'GET',poster=pid,session=session,expected=403)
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
        assert rpc('delete',program,unassigned,id=pid)['error']=='denied'
        assert rpc('delete',program,admin,id=pid)['deleted']
        assert rpc('load',program,instructor,id=pid)['error']=='denied'
        assert not rpc('restore',program,admin,id=pid)['deleted']
        assert rpc('load',program,instructor,id=pid)['state']['values']['poster-project']==winner
        if program == 'biomimicry-elementary':
            detail_ids[program] = pid
            result = request('/rest/v1/rpc/biomimicry_project_module', token=instructor, data={
                'p_action':'save', 'p':{'id':pid, 'program':program, 'module':'prompt',
                'revision':0, 'status':'in_progress', 'state':{'images':{'overview':digest}}}})
            assert result.get('revision') == 1, result.get('error')
            product = '/functions/v1/central-poster-media?' + urlencode(
                {'program':program,'id':pid,'project':'1','image':digest})
            assert request(product,method='GET',token=manager) == png
            request(product,method='GET',token=unassigned,expected=403)
        print(f'PASS {program}: real media and logo round trips, save, conflict, submission, archive, logout, rotation and program isolation',flush=True)
    assert len(instructor_codes) == 1, f'Expected single unified instructor code, got {instructor_codes}'
    unassigned_code = rpc('manage', 'premium', unassigned)['code']
    assert rpc('activities', 'premium', code=unassigned_code, ticket=secrets.token_hex(32))['error'] == 'no_activities'
    assert rpc('activities', 'premium', code='0000', ticket=secrets.token_hex(32))['error'] == 'code'
    assert request('/rest/v1/rpc/poster_instructor_codes', token=instructor, data={'p_action': 'list', 'p': {}})['error'] == 'denied'
    admin_codes = request('/rest/v1/rpc/poster_instructor_codes', token=admin, data={'p_action': 'list', 'p': {}})['instructors']
    manager_codes = request('/rest/v1/rpc/poster_instructor_codes', token=manager, data={'p_action': 'list', 'p': {}})['instructors']
    assert any(item['code'] in instructor_codes for item in admin_codes)
    assert any(item['code'] in instructor_codes for item in manager_codes)
    assert len(manager_codes) <= len(admin_codes)
    print('PASS unified instructor codes, no_activities distinction, and scoped instructor codes directory', flush=True)
    exec_sql(f"update public.users set is_active=false where auth_user_id='{accounts['instructor'][0]}';")
    assert rpc('manage','premium',instructor)['error']=='denied'
    print('PASS active Auth JWT cannot bypass revoked Dashboard account',flush=True)
    exec_sql(f"update public.users set is_active=true where auth_user_id='{accounts['instructor'][0]}';")
    def legacy(action, token=None, **payload):
        return request('/rest/v1/rpc/spacetech_poster', token=token,
                       data={'p_action': action, 'p': payload})

    for token in (instructor, manager, admin):
        assert 'space' in [activity['id'] for activity in legacy('manage', token)['activities']]
    assert not legacy('manage', unassigned)['activities']
    legacy_code = legacy('manage', instructor)['code']
    ticket, session = secrets.token_hex(32), secrets.token_hex(32)
    assert 'space' in [activity['id'] for activity in legacy('activities', code=legacy_code, ticket=ticket)['activities']]
    legacy_poster = legacy('create', activityId='space', ticket=ticket, session=session,
                           requestId=str(uuid.uuid4()), participants=[])
    assert legacy_poster.get('code'), legacy_poster.get('error')
    legacy_id = legacy_poster['id']
    detail_ids['spacetech'] = legacy_id
    legacy_url = '/functions/v1/poster-media?' + urlencode({'id':legacy_id,'image':digest})
    request(legacy_url, method='PUT', data=png, headers={'x-poster-session':session}, expected=204)
    assert legacy('save', id=legacy_id, session=session, revision=0,
                  state={'values': {'poster-project': 'Legacy fixture'}, 'participants':['One','Two'], 'media': {'main':digest}})['revision'] == 1
    assert request(legacy_url, method='GET', token=manager) == png
    request(legacy_url, method='GET', token=unassigned, expected=403)
    assert legacy('load', manager, id=legacy_id)['state']['media']['main'] == digest
    assert legacy('load', unassigned, id=legacy_id)['error'] == 'denied'
    assert any(p['id']==legacy_id and p['participants']=='One, Two'
               for a in legacy('manage',manager)['activities'] for p in a['posters'])
    assert legacy('submit', id=legacy_id, session=session, revision=1).get('error') is None
    assert legacy('delete', unassigned, id=legacy_id)['error'] == 'denied'
    assert legacy('delete', admin, id=legacy_id)['deleted']
    assert not legacy('restore', admin, id=legacy_id)['deleted']
    assert legacy('load', instructor, id=legacy_id)['state']['values']['poster-project'] == 'Legacy fixture'
    print('PASS legacy SpaceTech: save, approval receipt, role scope, delete and restore', flush=True)

    # Dual-role manager: own assignment, inactive instructor directory entry, and other managed groups.
    exec_sql(f"""update public.users set emp_id='1500' where auth_user_id='{accounts['activities_manager'][0]}';
      insert into public.contacts_instructors values (1500,'activities_manager-{run_id}','no');
      update public.activities set emp_id_2='1500' where row_id in ('qa-be','space');
      insert into public.activities(row_id,emp_id,school,grade,class_group,gefen_number,activity_season,school_id,activity_manager)
        values ('qa-be-managed',101,'Fixture','4','F','6089','school_2027',1,'activities_manager-{run_id}');""")
    dual = rpc('manage','biomimicry-elementary',manager)
    assert dual['code'] and {a['id']:a['canCreateGroup'] for a in dual['activities']} == {'qa-be':True,'qa-be-managed':False}, dual.get('error')
    assert legacy('manage',manager)['code'] == dual['code']
    ticket = secrets.token_hex(32)
    assert [a['id'] for a in rpc('activities','biomimicry-elementary',code=dual['code'],ticket=ticket)['activities']] == ['qa-be']
    def create_as_manager(activity):
        return rpc('staff_create','biomimicry-elementary',manager,activityId=activity,
                   requestId=str(uuid.uuid4()),ticket=secrets.token_hex(32),session=secrets.token_hex(32),participants=[])
    assert create_as_manager('qa-be-managed')['error'] == 'denied'
    own = create_as_manager('qa-be')
    assert own.get('id'), own.get('error')
    assert rpc('load','biomimicry-elementary',manager,id=own['id']).get('state') is not None
    legacy_own = request('/rest/v1/rpc/spacetech_group_entry',token=manager,data={'p_action':'staff_create','p':{
        'activityId':'space','requestId':str(uuid.uuid4()),'ticket':secrets.token_hex(32),
        'session':secrets.token_hex(32),'participants':[]}})
    assert legacy_own.get('id'), legacy_own.get('error')
    # Dispose only the two synthetic groups, after closing their dependent sessions.
    own_id, legacy_own_id = str(uuid.UUID(own['id'])), str(uuid.UUID(legacy_own['id']))
    exec_sql(f"delete from central_poster_private.sessions where poster_id='{own_id}'; "
             f"delete from poster_private.sessions where poster_id='{legacy_own_id}'; "
             f"delete from central_poster_private.posters where activity_id='qa-be' and id='{own_id}'; "
             f"delete from poster_private.posters where id='{legacy_own_id}'; "
             "delete from public.activities where row_id='qa-be-managed'; "
             "update public.activities set emp_id_2=null where row_id in ('qa-be','space'); "
             "delete from public.contacts_instructors where emp_id=1500; "
             f"update public.users set emp_id=null where auth_user_id='{accounts['activities_manager'][0]}';")
    assert rpc('manage','biomimicry-elementary',manager)['code'] is None
    print('PASS dual-role manager: own groups only, central and legacy creation',flush=True)

    # Compare both RPC bodies, ownership, ACLs and complete rows across rollback and reapply.
    root = Path(__file__).resolve().parents[1]
    up = (root/'migrations/20261215133000_management_participants.sql').read_text()
    down = (root/'rollback/management_participants.sql').read_text()
    exec_sql("""
      begin;
      create temp view integrity_snapshot as
        select (select jsonb_agg(to_jsonb(p) order by id) from central_poster_private.posters p) central_rows,
               (select jsonb_agg(to_jsonb(p) order by id) from poster_private.posters p) legacy_rows,
               (select jsonb_agg(jsonb_build_array(oid,proowner,proacl,pg_get_functiondef(oid)) order by oid)
                from pg_proc where oid in (
                  'central_poster_private.central_poster_before_biomimicry(text,jsonb)'::regprocedure,
                  'poster_sandbox_private.spacetech_poster_before_sandbox(text,jsonb)'::regprocedure)) functions;
      create temp table baseline as select * from integrity_snapshot;
    """ + down + down + """
      do $$ begin
        if (select functions::text like '%first_seen%' from integrity_snapshot) then
          raise exception 'rollback incomplete';
        end if;
      end $$;
    """ + up + up + """
      do $$ begin
        if exists (select * from baseline except select * from integrity_snapshot) then
          raise exception 'migration changed persisted data or function metadata';
        end if;
      end $$;
      rollback;
    """)
    print('PASS management migration reversal and reapply on both backends', flush=True)
    role_file = args.keys.with_name('fixture-roles.json')
    role_file.touch(mode=0o600, exist_ok=True)
    role_file.chmod(0o600)
    role_file.write_text(json.dumps({**{role: credentials[1] for role, credentials in accounts.items()},
                                     'instructor_code': rpc('manage', 'premium', instructor)['code'],
                                     'detail_ids':detail_ids, 'legacy_group_code': legacy_poster['code']}))


if __name__ == '__main__':
    main()
