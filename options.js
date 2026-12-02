const token = document.getElementById('token');
const rows = document.getElementById('categories');
const status = document.getElementById('status');

function render(settings) {
  rows.replaceChildren(...Object.entries(CATEGORIES).map(([key, def]) => {
    const s = { ...def, enabled: true, ...settings[key] };
    const tr = document.createElement('tr');
    tr.dataset.key = key;
    tr.innerHTML = '<td><input type="checkbox" class="enabled"></td><td><input type="color" class="color"></td>'
      + '<td><input class="label"></td><td class="desc"></td>';
    tr.querySelector('.enabled').checked = s.enabled;
    tr.querySelector('.color').value = s.color;
    tr.querySelector('.label').value = s.label;
    tr.querySelector('.desc').textContent = def.desc;
    return tr;
  }));
}

chrome.storage.local.get(['token', 'settings']).then(r => {
  token.value = r.token || '';
  render(r.settings || {});
});

document.getElementById('save').addEventListener('click', async () => {
  const settings = Object.fromEntries([...rows.children].map(tr => [tr.dataset.key, {
    enabled: tr.querySelector('.enabled').checked,
    color: tr.querySelector('.color').value,
    label: tr.querySelector('.label').value.trim() || CATEGORIES[tr.dataset.key].label,
  }]));
  await chrome.storage.local.set({ token: token.value.trim(), settings });
  status.textContent = 'Saved.';
});

document.getElementById('reset').addEventListener('click', () => {
  render({});
  status.textContent = 'Defaults restored. Click Save to keep them.';
});
