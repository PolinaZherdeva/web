// === IndexedDB Setup ===
const DB_NAME = 'usersDB_v4';
const DB_VERSION = 1;
let db; // переменная для открытого соединения с базой

/**
 * Открытие (или создание) базы IndexedDB
 */
function openDB() {
  return new Promise((resolve, reject) => {
    // запрос на открытие базы с указанной версией
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    // передаем ошибку в промис при неуспешном открытии БД
    req.onerror = () => reject(req.error);
    //  Обработчик который вызывается если бд еще не создана
    req.onupgradeneeded = e => {
      const db = e.target.result;
      // Проверяем, есть ли уже хранилище 'users'. Если нет — создаём.
      if (!db.objectStoreNames.contains('users')) {
        db.createObjectStore('users', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('logs')) {
        db.createObjectStore('logs', { autoIncrement: true });
      }
    };
    // при успешном открытии БД сохраняем объект БД в переменную
    req.onsuccess = () => { db = req.result; resolve(db); };
  });
}

/**
 * Добавление нового пользователя в хранилище 'users'
 */
async function addUser(user) {
  return new Promise((resolve, reject) => {
    // создаем транзакцию tx для работы с бд db. Берем оттуда хранилище users
    // readwrite - режим транзакции для добавления/изменения данных
    const tx = db.transaction('users', 'readwrite'); 
    // получаем доступ к object store users внутри этой транзакции и добавляем объект user
    tx.objectStore('users').add(user);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

async function getAllUsers() {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('users', 'readonly');
    const req = tx.objectStore('users').getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Записать действие пользователя в лог
 */
function logAction(action) {
  const tx = db.transaction('logs', 'readwrite');
  // дата + событие
  tx.objectStore('logs').add({ ts: new Date().toISOString(), action });
}

// === UI Logic ===
document.addEventListener('DOMContentLoaded', async () => {
  await openDB(); // открываем базу данных
  updateUserCount(); // обновляем счётчик пользователей

  //получаем ссылки на элементы формы
  const form = document.getElementById('regForm');
  const feedback = document.getElementById('formFeedback');
  const photoInput = document.getElementById('photo');
  const photoPreview = document.getElementById('photoPreview');
  let currentPhotoData = null;

  //обработчик выбора фото
  photoInput.addEventListener('change', e => {
    const f = e.target.files[0];
    if (!f) return;
    const reader = new FileReader(); // объект FileReader — позволяет читать содержимое файла на стороне клиента
    // ждем когда файл полностью прочитан
    reader.onload = () => {
      currentPhotoData = reader.result; // сохраняем результат чтения
      //вставляем фото
      photoPreview.innerHTML = `<img src="${currentPhotoData}" alt="Фото" style="width:100%;height:100%;object-fit:cover">`;
    };
    reader.readAsDataURL(f); // запускаем чтение файла f в формате DataURL (base64).
  });

  //очистка всех данных формы
  document.getElementById('clearBtn').onclick = () => {
    form.reset();
    currentPhotoData = null;
    photoPreview.textContent = 'Нет фото';
    feedback.textContent = '';
  };

  //кнопка "Список пользователей" - открытие нового окна со всеми пользователями
  document.getElementById('openList').onclick = async () => {
    const users = await getAllUsers();
    const w = window.open('', '_blank', 'width=700,height=600'); // сохраняем ссылку на новое окно
    w.document.write('<h2>Пользователи</h2>');
    if (!users.length) w.document.write('<p>Нет данных</p>');
    else {
      w.document.write('<table border="1" cellpadding="6"><tr><th>#</th><th>Имя</th><th>Email</th><th>Visible</th></tr>');
      users.forEach((u,i)=>{
        w.document.write(`<tr><td>${i+1}</td><td>${u.username}</td><td>${u.email}</td><td>${u.visible}</td></tr>`);
      });
      w.document.write('</table>');
    }
  };

   // обработчик отправки формы регистрации
  form.addEventListener('submit', async e => {
    e.preventDefault(); //отмена стандартного поведения браузера (отправка и перезагрузка формы)
    feedback.textContent = ''; // очищает блок сообщений feedback от прошлых ошибок или уведомлений

    //получаем данные формы
    const username = form.username.value.trim();
    const email = form.email.value.trim();
    const password = form.password.value;
    const confirm = form.confirm.value;
    const description = form.description.value;
    const visible = form.visible.checked;

    if (!/^[A-Za-z0-9_]{3,30}$/.test(username))
      return showError('Некорректное имя');

    if (password.length < 8)
      return showError('Пароль короткий');

    if (password !== confirm)
      return showError('Пароли не совпадают');

    // Проверка уникальности
    const all = await getAllUsers();
    if (all.some(u=>u.username.toLowerCase()===username.toLowerCase())) // без учета регистра
      return showError('Имя уже занято');
    if (all.some(u=>u.email.toLowerCase()===email.toLowerCase()))
      return showError('Email уже зарегистрирован');

    const passwordHash = await sha256(password); 
    //объект пользователя
    const user = {
      id: crypto.randomUUID(),  // уникальный id
      username, email,
      passwordHash,
      description,
      photo: currentPhotoData,
      visible,
      createdAt: new Date().toISOString()
    };
    await addUser(user); //сохраняем пользователя
    logAction(`Registered: ${username}`);  // пишем лог
    showSuccess('Пользователь сохранён');
    updateUserCount(); // обновляем счетчик

    //очищаем поля ввода
    form.password.value = '';
    form.confirm.value = '';
  });

  function showError(msg){ 
    feedback.innerHTML = `<div class="error">${msg}</div>`; 
    logAction(`Error: ${msg}`); // запись ошибки в лог
}

  function showSuccess(msg){ 
    feedback.innerHTML = `<div class="success">${msg}</div>`; 
}
  
  //подсчет и вывод количества пользователей
  async function updateUserCount() {
    const users = await getAllUsers();
    document.getElementById('userCount').textContent = users.length;
  }

  // функция для вычисления SHA-256 хэша строки
  async function sha256(str){
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    return Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,'0')).join('');
  }
});
