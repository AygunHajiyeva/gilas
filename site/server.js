// Gilas accounts and wardrobes on Supabase.
// The key below is the public one, made to be used in a web page. What each person may read or change
// is decided by the row level security rules in the database, never by this file.
const cloud = (() => {
  let api = null;
  try {
    api = supabase.createClient('https://egbykrxbpofotxyxtimw.supabase.co', 'sb_publishable_jgMlc9rqEWgwDW3Ti_OkAg_JsfWuOHt',
      { auth: { flowType: 'implicit', persistSession: true, autoRefreshToken: true } });
  } catch {}
  const must = ({ data, error }) => { if (error) throw error; return data; };
  const auth = () => { if (!api) throw new Error('offline'); return api.auth; };
  const person = user => user && { id: user.id, email: user.email, name: user.user_metadata?.name || '' };
  let sent = new Map();   // photos the server already has

  return {
    who: async () => api ? person((await api.auth.getSession()).data.session?.user) : null,
    signUp: async (email, password, name) => {
      // a small server function makes the account, so no confirmation email is needed
      auth();
      const { code } = must(await api.functions.invoke('create-account', { body: { email, password, name } }));
      if (code !== 'ok') throw Object.assign(new Error(code), { code });
      return person(must(await api.auth.signInWithPassword({ email, password })).user);
    },
    logIn: async (email, password) => person(must(await auth().signInWithPassword({ email, password })).user),
    logOut: async () => { sent = new Map(); if (api) await api.auth.signOut({ scope: 'local' }); },
    sendReset: async email => must(await auth().resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname })),
    setPassword: async password => must(await auth().updateUser({ password })),
    deleteAccount: async () => { must(await api.rpc('delete_my_account')); sent = new Map(); await api.auth.signOut({ scope: 'local' }).catch(() => {}); },

    // a picture of the person in a look, made by the server function try-on
    tryOn: async body => { auth(); return must(await api.functions.invoke('try-on', { body })); },

    // the saved wardrobe with its photos, or null for a new account
    pull: async () => {
      const [rows, photos] = (await Promise.all([api.from('wardrobes').select('data'), api.from('photos').select('id,img')])).map(must);
      sent = new Map(photos.map(p => [p.id, p.img]));
      const data = rows[0]?.data;
      if (!data) return null;
      data.items = data.items.map(i => i.img ? i : { ...i, img: sent.get(i.id) || '' });
      if (data.profile.photo) data.profile.photo = sent.get('me') || '';
      if (data.profile.avatar) { if (sent.has('avatar')) data.profile.avatar.img = sent.get('avatar'); else data.profile.avatar = null; }
      return data;
    },
    // photos go into their own table, once each; everything else is one small record
    push: async state => {
      const { user, pending, forecast, ...data } = structuredClone(state), photos = new Map();
      data.items = data.items.map(i => { if (!i.img.startsWith('data:')) return i; photos.set(i.id, i.img); return { ...i, img: '' }; });
      if (data.profile.photo) { photos.set('me', data.profile.photo); data.profile.photo = 'me'; }
      if (data.profile.avatar) { photos.set('avatar', data.profile.avatar.img); data.profile.avatar.img = ''; }
      for (const [id, img] of photos) if (sent.get(id) !== img) { must(await api.from('photos').upsert({ user_id: user.id, id, img })); sent.set(id, img); }
      must(await api.from('wardrobes').upsert({ user_id: user.id, data, updated_at: new Date().toISOString() }));
      const gone = [...sent.keys()].filter(id => !photos.has(id));
      if (gone.length) { must(await api.from('photos').delete().in('id', gone)); gone.forEach(id => sent.delete(id)); }
    }
  };
})();
