(() => {
  'use strict';
  const config = window.PROVITY_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const names = {
    sales_cabang: 'Sales Cabang',
    sales_custab: 'Sales Custab',
    mg_toko: '%MG Toko',
    departement: 'Toko Per Departement',
    stock_sembako: 'Stock Sembako',
    project_tracking: 'Project Tracking'
  };
  const menu = new URLSearchParams(location.search).get('menu');
  const nextPortal = 'Portal.html' + (names[menu] ? '?menu=' + encodeURIComponent(menu) : '');
  const showStatus = (message, good = false) => {
    const node = $('status');
    if (!node) return;
    node.textContent = message;
    node.classList.toggle('ok', good);
  };

  if (!window.supabase || !config.url || !config.key || config.url.includes('YOUR_') || config.key.includes('YOUR_')) {
    showStatus('Login V3: Konfigurasi Supabase belum lengkap. Periksa config.js.');
    return;
  }

  const sb = window.supabase.createClient(config.url, config.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });

  async function getProfile() {
    const { data: { user }, error: authError } = await sb.auth.getUser();
    if (authError || !user) throw new Error('Sesi login tidak ditemukan.');
    const { data, error } = await sb.from('user_profiles')
      .select('user_id,login_id,full_name,role,area_code,is_active')
      .eq('user_id', user.id).single();
    if (error || !data || !data.is_active) throw new Error('Akun tidak aktif atau profil belum terdaftar.');
    return data;
  }

  async function signInByUserId(userId, password) {
    const endpoint = config.url.replace(/\/$/, '') + '/functions/v1/login-by-id';
    let response;
    try { response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'apikey': config.key },
      body: JSON.stringify({ login_id: userId, password })
    }); } catch (_) { throw new Error('Login V3: koneksi ke login-by-id gagal. Periksa koneksi, Origin, atau konfigurasi Edge Function.'); }
    let payload = {};
    try { payload = await response.json(); } catch (_) {}
    if (!response.ok || !payload.session?.access_token || !payload.session?.refresh_token) {
      throw new Error('Login V3 (' + response.status + '): ' + (payload.error || 'User ID atau password tidak sesuai, atau akun belum aktif.'));
    }
    const { error } = await sb.auth.setSession({
      access_token: payload.session.access_token,
      refresh_token: payload.session.refresh_token
    });
    if (error) throw new Error('Login berhasil divalidasi, tetapi sesi tidak dapat disimpan. Silakan coba lagi.');
    return payload.profile || null;
  }

  if ($('login')) {
    const pw = $('pw');
    $('show').addEventListener('click', () => {
      const visible = pw.type === 'password';
      pw.type = visible ? 'text' : 'password';
      $('show').textContent = visible ? 'SEMBUNYI' : 'LIHAT';
      $('show').setAttribute('aria-label', visible ? 'Sembunyikan password' : 'Tampilkan password');
    });

    // If an authenticated session already exists, skip the login form.
    sb.auth.getSession().then(async ({ data }) => {
      if (!data.session) return;
      try { await getProfile(); location.replace(nextPortal); }
      catch (_) { await sb.auth.signOut(); }
    });

    $('login').addEventListener('submit', async (event) => {
      event.preventDefault();
      const button = $('submit');
      const userId = $('uid').value.trim().replace(/\s+/g, ' ').toUpperCase();
      const password = pw.value;
      if (!userId || !password) return;
      button.disabled = true;
      button.textContent = 'MEMVERIFIKASI...';
      showStatus('Memeriksa User ID dan password...');
      try {
        await signInByUserId(userId, password);
        const profile = await getProfile();
        showStatus('Login berhasil. Mengarahkan ke portal...', true);
        // Keep role and active-state enforcement on every protected page too.
        if (profile.role === 'ADMIN') location.replace('Portal.html');
        else location.replace(nextPortal);
      } catch (error) {
        await sb.auth.signOut();
        showStatus(error.message || 'Login gagal. Periksa kembali User ID dan password.');
      } finally {
        button.disabled = false;
        button.textContent = 'MASUK DASHBOARD';
      }
    });
    return;
  }

  async function protectPage() {
    let profile;
    try { profile = await getProfile(); }
    catch (_) {
      await sb.auth.signOut();
      location.replace('index.html' + (names[menu] ? '?menu=' + encodeURIComponent(menu) : ''));
      return;
    }

    const main = document.querySelector('main');
    if (main) main.hidden = false;
    const status = $('status');
    if (status) status.textContent = '';
    if ($('account')) $('account').textContent = (profile.full_name || profile.login_id || 'Pengguna') + ' · ' + profile.role;

    if ($('logout')) {
      $('logout').hidden = false;
      $('logout').onclick = async () => {
        await sb.auth.signOut();
        location.replace('index.html');
      };
    }

    if ($('admin')) $('admin').hidden = profile.role !== 'ADMIN';
    if ($('upload') && profile.role !== 'ADMIN') {
      location.replace('Portal.html');
      return;
    }

    if (names[menu] && $('detail')) {
      $('detail').hidden = false;
      $('detailTitle').textContent = names[menu];
      $('detail').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    document.querySelectorAll('[data-key]').forEach((card) => {
      const key = card.dataset.key;
      const url = new URL('Portal.html?menu=' + encodeURIComponent(key), location.href).href;
      const wa = card.querySelector('[data-wa]');
      if (wa) wa.href = 'https://wa.me/?text=' + encodeURIComponent('PROVITY - ' + names[key] + '\n' + url);
      const copy = card.querySelector('[data-copy]');
      if (copy) copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(url);
          card.querySelector('.notice').textContent = 'Link portal berhasil disalin.';
        } catch (_) {
          window.prompt('Salin link portal:', url);
        }
      };
      const download = card.querySelector('[data-download]');
      if (download) download.onclick = () => {
        const shortcut = '<!doctype html><html lang="id"><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=' + url + '"><title>' + names[key] + ' | PROVITY</title><body><p>Menghubungkan ke PROVITY SECURE...</p><a href="' + url + '">Buka portal</a></body></html>';
        const blob = new Blob([shortcut], { type: 'text/html;charset=utf-8' });
        const objectUrl = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = objectUrl;
        anchor.download = key + '-shortcut.html';
        document.body.append(anchor); anchor.click(); anchor.remove();
        setTimeout(() => URL.revokeObjectURL(objectUrl), 1200);
        card.querySelector('.notice').textContent = 'Shortcut portal berhasil dibuat.';
      };
    });

    if (!$('upload')) return;
    let page = 0;
    async function loadHistory(reset = true) {
      if (reset) { page = 0; $('history').replaceChildren(); }
      const { data, error } = await sb.from('portal_upload_history').select('*')
        .order('id', { ascending: false }).range(page * 50, page * 50 + 49);
      if (error) { $('uploadStatus').textContent = 'Gagal membaca riwayat: ' + error.message; return; }
      for (const row of data || []) {
        const tr = document.createElement('tr');
        const values = [new Date(row.created_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }), names[row.dataset] || row.dataset, row.actor_name, row.file_name, row.status, row.commit_sha || row.note || ''];
        values.forEach((value) => { const td = document.createElement('td'); td.textContent = value ?? ''; tr.append(td); });
        $('history').append(tr);
      }
      $('more').disabled = !data || data.length < 50;
      page++;
    }
    $('refresh').onclick = () => loadHistory(true);
    $('more').onclick = () => loadHistory(false);
    $('upload').onsubmit = async (event) => {
      event.preventDefault();
      const file = $('file').files[0];
      const button = event.submitter;
      if (!file || !window.confirm('File master akan di-replace. Lanjutkan?')) return;
      button.disabled = true;
      $('uploadStatus').textContent = 'Mengirim file ke backend...';
      try {
        const form = new FormData();
        form.append('file', file);
        form.append('dataset', $('dataset').value);
        const { data: { session } } = await sb.auth.getSession();
        if (!session) throw new Error('Sesi berakhir. Silakan login kembali.');
        const response = await fetch(config.url.replace(/\/$/, '') + '/functions/v1/portal-data', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + session.access_token, apikey: config.key },
          body: form
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Upload gagal.');
        $('uploadStatus').textContent = 'Upload berhasil. Commit GitHub: ' + result.commit;
      } catch (error) {
        $('uploadStatus').textContent = error.message || 'Upload gagal.';
      } finally {
        button.disabled = false;
        await loadHistory(true);
      }
    };
    await loadHistory(true);
  }

  protectPage().catch((error) => showStatus(error.message || 'Terjadi kesalahan sistem.'));
})();
