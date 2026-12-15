// ============================================================
// TELEGRAM MINI APP — Гонки
// Используемые API: ready, expand, setHeaderColor,
// setBackgroundColor, disableVerticalSwipes, initDataUnsafe.user,
// MainButton (setText/show/hide/onClick/setColor), HapticFeedback
// ============================================================
const tg = (window.Telegram && window.Telegram.WebApp) ? window.Telegram.WebApp : null;

if (tg) {
    tg.ready();
    tg.expand();                                   // развернуть на весь экран
    tg.setHeaderColor && tg.setHeaderColor('#1a1a2e');
    tg.setBackgroundColor && tg.setBackgroundColor('#1a1a2e');
    tg.disableVerticalSwipes && tg.disableVerticalSwipes(); // защита от случайного свайпа вниз во время игры

    // Приветствие по имени пользователя Telegram
    const user = tg.initDataUnsafe && tg.initDataUnsafe.user;
    if (user && user.first_name) {
        document.getElementById('greeting').textContent = 'Привет, ' + user.first_name + '!';
    }
    tg.MainButton.setColor('#27ae60');
}

// Вибрация
function haptic(kind) {
    if (!tg || !tg.HapticFeedback) return;
    if (kind === 'error') tg.HapticFeedback.notificationOccurred('error');
    else tg.HapticFeedback.impactOccurred(kind); // 'light' | 'medium'
}

// -------------------- Игра --------------------
(function () {
    const container = document.getElementById('game-container');
    const player = document.getElementById('player-car');
    const levelDisplay = document.getElementById('game-level');
    const scoreDisplay = document.getElementById('game-score');
    const msgDisplay = document.getElementById('message');
    const fallbackBtn = document.getElementById('start-fallback');
    const btnLeft = document.getElementById('btn-left');
    const btnRight = document.getElementById('btn-right');

    const CAR_W = 46;
    const HITBOX_PAD_X = 6;          // выступ колёс/зеркал
    const DOUBLE_SPAWN_LEVEL = 20;   // с какого уровня по 2 машины

    let ROAD_W = 0, ROAD_H = 0, LANES = [];
    let isGameRunning = false;
    let animationId;
    let score = 0;
    let currentLevel = 1;
    let lastTime = 0;
    let enemySpawnTimer = 0;
    let enemySpeed = 4;
    let spawnRate = 1500;
    let playerX = 0;
    const moveSpeed = 5;
    let enemies = [];

    // Размеры дороги считаем динамически (экраны телефонов разные)
    function measure() {
        ROAD_W = container.clientWidth;
        ROAD_H = container.clientHeight;
        const laneW = ROAD_W / 4;
        LANES = [0, 1, 2, 3].map(i => Math.round(laneW * i + (laneW - CAR_W) / 2));
        playerX = Math.min(playerX, ROAD_W - CAR_W);
        player.style.left = playerX + 'px';
    }
    window.addEventListener('resize', measure);

    // ----- Управление: сенсорные кнопки (удержание) + клавиатура -----
    const keys = {};
    function bindHold(el, key) {
        el.addEventListener('pointerdown', e => { e.preventDefault(); keys[key] = true; });
        ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev =>
            el.addEventListener(ev, () => { keys[key] = false; }));
        el.addEventListener('contextmenu', e => e.preventDefault());
    }
    bindHold(btnLeft, 'ArrowLeft');
    bindHold(btnRight, 'ArrowRight');
    document.addEventListener('keydown', e => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { keys[e.key] = true; e.preventDefault(); }
    });
    document.addEventListener('keyup', e => { keys[e.key] = false; });

    // ----- Кнопка старта: MainButton в Telegram, обычная кнопка в браузере -----
    function showStart(text) {
        if (tg && tg.MainButton) { tg.MainButton.setText(text); tg.MainButton.show(); }
        else { fallbackBtn.textContent = text; fallbackBtn.style.display = 'block'; }
    }
    function hideStart() {
        if (tg && tg.MainButton) tg.MainButton.hide();
        fallbackBtn.style.display = 'none';
    }
    function onStartClick() { if (!isGameRunning) startGame(); }
    if (tg && tg.MainButton) tg.MainButton.onClick(onStartClick);
    fallbackBtn.addEventListener('click', onStartClick);

    // ----- Спавн врагов (4 полосы, с 20 уровня — по 2 в разных полосах) -----
    function spawnEnemy(laneIndex) {
        if (!isGameRunning) return;
        const enemy = document.createElement('div');
        enemy.classList.add('car', 'enemy-car');
        const colors = ['color-red', 'color-green', 'color-yellow', 'color-purple'];
        enemy.classList.add(colors[Math.floor(Math.random() * colors.length)]);

        const leftPos = LANES[laneIndex];
        enemy.style.left = leftPos + 'px';
        enemy.style.top = '-100px';
        enemy.innerHTML = `
            <div class="wheel wheel-fl"></div><div class="wheel wheel-fr"></div>
            <div class="wheel wheel-bl"></div><div class="wheel wheel-br"></div>
            <div class="mirror mirror-l"></div><div class="mirror mirror-r"></div>
            <div class="windshield"></div><div class="rear-window"></div>
            <div class="headlight headlight-l"></div><div class="headlight headlight-r"></div>
            <div class="taillight taillight-l"></div><div class="taillight taillight-r"></div>`;
        container.appendChild(enemy);
        enemies.push({ element: enemy, y: -100 });
    }

    function spawnWave() {
        const count = currentLevel >= DOUBLE_SPAWN_LEVEL ? 2 : 1;
        const order = [0, 1, 2, 3];
        for (let i = order.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const t = order[i]; order[i] = order[j]; order[j] = t;
        }
        for (let k = 0; k < count; k++) spawnEnemy(order[k]);
    }

    // ----- Игровой цикл -----
    function gameLoop(timestamp) {
        if (!isGameRunning) return;
        if (!lastTime) lastTime = timestamp;
        const deltaTime = timestamp - lastTime;
        lastTime = timestamp;

        // Свободный ход
        if (keys['ArrowLeft'])  playerX = Math.max(0, playerX - moveSpeed);
        if (keys['ArrowRight']) playerX = Math.min(ROAD_W - CAR_W, playerX + moveSpeed);
        player.style.left = playerX + 'px';

        enemySpawnTimer += deltaTime;
        if (enemySpawnTimer > spawnRate) { spawnWave(); enemySpawnTimer = 0; }

        for (let i = enemies.length - 1; i >= 0; i--) {
            const enemy = enemies[i];
            enemy.y += enemySpeed;
            enemy.element.style.top = enemy.y + 'px';

            if (enemy.y > ROAD_H) {
                enemy.element.remove();
                enemies.splice(i, 1);
                score++;
                scoreDisplay.textContent = score;
                if (score % 5 === 0) {
                    currentLevel = Math.floor(score / 5) + 1;
                    levelDisplay.textContent = currentLevel;
                    enemySpeed += 0.5;
                    spawnRate = Math.max(400, spawnRate - 100);
                    haptic('medium'); // вибрация на новом уровне
                }
            } else {
                const p = player.getBoundingClientRect();
                const en = enemy.element.getBoundingClientRect();
                if (
                    p.left - HITBOX_PAD_X < en.right + HITBOX_PAD_X &&
                    p.right + HITBOX_PAD_X > en.left - HITBOX_PAD_X &&
                    p.top < en.bottom &&
                    p.bottom > en.top
                ) {
                    endGame();
                    return;
                }
            }
        }
        animationId = requestAnimationFrame(gameLoop);
    }

    function startGame() {
        measure();
        isGameRunning = true;
        score = 0;
        currentLevel = 1;
        enemySpeed = 4;
        spawnRate = 1500;
        enemies.forEach(e => e.element.remove());
        enemies = [];
        playerX = (ROAD_W - CAR_W) / 2;
        player.style.left = playerX + 'px';
        msgDisplay.textContent = '';
        levelDisplay.textContent = '1';
        scoreDisplay.textContent = '0';
        lastTime = 0;
        enemySpawnTimer = 0;
        hideStart();
        haptic('light');
        animationId = requestAnimationFrame(gameLoop);
    }

    function endGame() {
        isGameRunning = false;
        cancelAnimationFrame(animationId);
        msgDisplay.textContent = '💥 Авария! Счёт: ' + score;
        haptic('error');            // вибрация "ошибка" при столкновении
        showStart('🔄 Ещё раз');
    }

    measure();
    playerX = (ROAD_W - CAR_W) / 2;
    player.style.left = playerX + 'px';
    showStart('🏁 Начать гонку');
})();
