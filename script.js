// ELEMENTOS DO DOM
const todoForm = document.getElementById('todo-form');
const todoInput = document.getElementById('todo-input');
const priorityInput = document.getElementById('priority-input');
const todoList = document.getElementById('todo-list');
const loadingIndicator = document.getElementById('loading');
const emptyState = document.getElementById('empty-state');
const emptyTitle = document.getElementById('empty-title');
const emptySubtitle = document.getElementById('empty-subtitle');

const totalCountEl = document.getElementById('total-count');
const pendingCountEl = document.getElementById('pending-count');
const completedCountEl = document.getElementById('completed-count');
const progressPercentEl = document.getElementById('progress-percent');
const progressFillEl = document.getElementById('progress-fill');
const progressBarTrackEl = document.getElementById('progress-bar-track');

const resultsInfoEl = document.getElementById('results-info');
const clearCompletedBtn = document.getElementById('clear-completed-btn');

// Filtros
const searchInput = document.getElementById('search-input');
const filterStatus = document.getElementById('filter-status');
const filterPriority = document.getElementById('filter-priority');

// Banco SQLite
const dbStatusDot = document.getElementById('db-status-dot');
const dbStatusText = document.getElementById('db-status-text');
const exportDbBtn = document.getElementById('export-db-btn');
const importDbBtn = document.getElementById('import-db-btn');
const importDbInput = document.getElementById('import-db-input');

// Tema, PWA e notificações
const installAppBtn = document.getElementById('install-app-btn');
const themeToggleBtn = document.getElementById('theme-toggle');
const themeIconEl = themeToggleBtn.querySelector('.theme-icon');
const metaThemeColor = document.getElementById('meta-theme-color');
const toastContainer = document.getElementById('toast-container');

let deferredInstallPrompt = null;

// Estado em memória (espelho do SQLite)
let allTodos = [];
let editingId = null;

// UTILITÁRIOS DE UI
function formatBytes(bytes) {
    if (!bytes || bytes < 1024) return `${bytes || 0} B`;
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb.toFixed(1)} KB`;
    return `${(kb / 1024).toFixed(2)} MB`;
}

function formatDate(isoString) {
    if (!isoString) return 'Sem data';
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return 'Sem data';
    return date.toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
}

function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    toastContainer.appendChild(toast);

    requestAnimationFrame(() => toast.classList.add('show'));

    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 250);
    }, 3200);
}

function updateDbStatus(sizeBytes, errorMessage = null) {
    if (errorMessage) {
        dbStatusDot.className = 'status-dot error';
        dbStatusText.textContent = errorMessage;
        return;
    }

    const mode = window.TodoDB.getStorageMode();
    dbStatusDot.className = mode === 'indexeddb' ? 'status-dot ready' : 'status-dot warn';
    const modeLabel = mode === 'indexeddb' ? 'SQLite salvo no dispositivo' : 'SQLite em memória';
    dbStatusText.textContent = `${modeLabel} · ${formatBytes(sizeBytes)}`;
}

function updateStats() {
    const total = allTodos.length;
    const completed = allTodos.filter((t) => t.is_completed).length;
    const pending = total - completed;
    const percent = total === 0 ? 0 : Math.round((completed / total) * 100);

    totalCountEl.textContent = total;
    pendingCountEl.textContent = pending;
    completedCountEl.textContent = completed;
    progressPercentEl.textContent = `${percent}%`;
    progressFillEl.style.width = `${percent}%`;
    progressBarTrackEl.setAttribute('aria-valuenow', String(percent));

    clearCompletedBtn.classList.toggle('hidden', completed === 0);
}

function getFilteredTodos() {
    const searchText = searchInput.value.trim().toLowerCase();
    const status = filterStatus.value;
    const priority = filterPriority.value;

    return allTodos.filter((todo) => {
        const matchesSearch = todo.task.toLowerCase().includes(searchText);
        const matchesStatus =
            status === 'all'
                ? true
                : status === 'completed'
                    ? todo.is_completed
                    : !todo.is_completed;
        const matchesPriority = priority === 'all' ? true : todo.priority === priority;

        return matchesSearch && matchesStatus && matchesPriority;
    });
}

function updateResultsInfo(filteredCount) {
    const total = allTodos.length;
    const isFiltered =
        searchInput.value.trim() !== '' ||
        filterStatus.value !== 'all' ||
        filterPriority.value !== 'all';

    if (isFiltered) {
        resultsInfoEl.textContent = `Exibindo ${filteredCount} de ${total} ${total === 1 ? 'tarefa' : 'tarefas'}`;
    } else {
        resultsInfoEl.textContent = `${total} ${total === 1 ? 'tarefa' : 'tarefas'}`;
    }
}

function createIconSvg(type) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');

    if (type === 'edit') {
        const p1 = document.createElementNS(ns, 'path');
        p1.setAttribute('d', 'M12 20h9');
        const p2 = document.createElementNS(ns, 'path');
        p2.setAttribute('d', 'M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z');
        svg.append(p1, p2);
    } else if (type === 'delete') {
        const p1 = document.createElementNS(ns, 'polyline');
        p1.setAttribute('points', '3 6 5 6 21 6');
        const p2 = document.createElementNS(ns, 'path');
        p2.setAttribute('d', 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6');
        const p3 = document.createElementNS(ns, 'path');
        p3.setAttribute('d', 'M10 11v6');
        const p4 = document.createElementNS(ns, 'path');
        p4.setAttribute('d', 'M14 11v6');
        const p5 = document.createElementNS(ns, 'path');
        p5.setAttribute('d', 'M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2');
        svg.append(p1, p2, p3, p4, p5);
    }
    return svg;
}

function applyFilters() {
    const filteredTodos = getFilteredTodos();
    updateResultsInfo(filteredTodos.length);
    renderTodoList(filteredTodos);
}

function renderTodoList(todos) {
    todoList.innerHTML = '';

    if (todos.length === 0) {
        emptyState.classList.remove('hidden');
        if (allTodos.length === 0) {
            emptyTitle.textContent = 'Nenhuma tarefa por aqui';
            emptySubtitle.textContent = 'Adicione sua primeira tarefa acima para começar.';
        } else {
            emptyTitle.textContent = 'Nenhuma tarefa encontrada';
            emptySubtitle.textContent = 'Tente limpar a busca ou alterar os filtros.';
        }
        return;
    }

    emptyState.classList.add('hidden');
    const fragment = document.createDocumentFragment();
    todos.forEach((todo) => {
        const itemEl = editingId === todo.id ? buildEditItem(todo) : buildTodoItem(todo);
        fragment.appendChild(itemEl);
    });
    todoList.appendChild(fragment);
}

function buildTodoItem(todo) {
    const li = document.createElement('li');
    li.className = `todo-item ${todo.is_completed ? 'completed' : ''}`;
    li.dataset.id = String(todo.id);

    const content = document.createElement('div');
    content.className = 'todo-content';

    const checkboxLabel = document.createElement('label');
    checkboxLabel.className = 'checkbox-wrap';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = todo.is_completed;
    checkbox.setAttribute('aria-label', `Marcar "${todo.task}" como ${todo.is_completed ? 'pendente' : 'concluída'}`);
    checkbox.addEventListener('change', () => toggleTodo(todo.id, checkbox.checked));

    const customBox = document.createElement('span');
    customBox.className = 'custom-checkbox';
    customBox.setAttribute('aria-hidden', 'true');

    checkboxLabel.append(checkbox, customBox);

    const details = document.createElement('div');
    details.className = 'task-details';

    const metaRow = document.createElement('div');
    metaRow.className = 'task-meta';

    const badge = document.createElement('span');
    const prioritySlug = todo.priority === 'Alta' ? 'alta' : todo.priority === 'Média' ? 'media' : 'baixa';
    badge.className = `priority-badge priority-${prioritySlug}`;
    badge.textContent = todo.priority;

    const dateSpan = document.createElement('span');
    dateSpan.className = 'task-date';
    dateSpan.textContent = formatDate(todo.created_at);

    metaRow.append(badge, dateSpan);

    const taskText = document.createElement('p');
    taskText.className = 'task-text';
    taskText.textContent = todo.task;

    details.append(metaRow, taskText);
    content.append(checkboxLabel, details);

    const actions = document.createElement('div');
    actions.className = 'actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'action-btn edit-btn';
    editBtn.setAttribute('aria-label', `Editar "${todo.task}"`);
    editBtn.title = 'Editar';
    editBtn.append(createIconSvg('edit'));
    editBtn.addEventListener('click', () => {
        editingId = todo.id;
        applyFilters();
        const input = todoList.querySelector(`#edit-task-${todo.id}`);
        if (input) {
            input.focus();
            input.select();
        }
    });

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'action-btn delete-btn';
    deleteBtn.setAttribute('aria-label', `Excluir "${todo.task}"`);
    deleteBtn.title = 'Excluir';
    deleteBtn.append(createIconSvg('delete'));
    deleteBtn.addEventListener('click', () => deleteTodo(todo.id));

    actions.append(editBtn, deleteBtn);
    li.append(content, actions);

    return li;
}

function buildEditItem(todo) {
    const li = document.createElement('li');
    li.className = 'todo-item editing';
    li.dataset.id = String(todo.id);

    const form = document.createElement('form');
    form.className = 'edit-mode-container';

    const inputsWrap = document.createElement('div');
    inputsWrap.className = 'edit-mode-inputs';

    const textInput = document.createElement('input');
    textInput.type = 'text';
    textInput.id = `edit-task-${todo.id}`;
    textInput.value = todo.task;
    textInput.maxLength = 200;
    textInput.required = true;
    textInput.setAttribute('aria-label', 'Editar descrição da tarefa');

    const select = document.createElement('select');
    select.id = `edit-priority-${todo.id}`;
    select.setAttribute('aria-label', 'Editar prioridade');
    ['Baixa', 'Média', 'Alta'].forEach((level) => {
        const opt = document.createElement('option');
        opt.value = level;
        opt.textContent = level;
        if (todo.priority === level) opt.selected = true;
        select.appendChild(opt);
    });

    inputsWrap.append(textInput, select);

    const buttonsWrap = document.createElement('div');
    buttonsWrap.className = 'edit-mode-buttons';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'cancel-btn';
    cancelBtn.textContent = 'Cancelar';
    cancelBtn.addEventListener('click', () => {
        editingId = null;
        applyFilters();
    });

    const saveBtn = document.createElement('button');
    saveBtn.type = 'submit';
    saveBtn.className = 'save-btn';
    saveBtn.textContent = 'Salvar';

    buttonsWrap.append(cancelBtn, saveBtn);
    form.append(inputsWrap, buttonsWrap);

    form.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            editingId = null;
            applyFilters();
        }
    });

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const newTask = textInput.value.trim();
        const newPriority = select.value;
        if (!newTask) {
            textInput.focus();
            return;
        }
        await saveEdit(todo.id, newTask, newPriority);
    });

    li.appendChild(form);
    return li;
}

// OPERAÇÕES CRUD NO SQLITE
async function addTodo(e) {
    e.preventDefault();
    const task = todoInput.value.trim();
    const priority = priorityInput.value;
    if (!task) return;

    try {
        const { todo, sizeBytes } = await window.TodoDB.add(task, priority);
        allTodos.unshift(todo);
        todoInput.value = '';
        todoInput.focus();
        updateDbStatus(sizeBytes);
        applyFilters();
        updateStats();
        showToast('Tarefa adicionada!', 'success');
    } catch (err) {
        console.error('Erro ao adicionar tarefa:', err);
        showToast('Não foi possível salvar a tarefa.', 'error');
    }
}

async function toggleTodo(id, isCompleted) {
    try {
        const { sizeBytes } = await window.TodoDB.toggle(id, isCompleted);
        allTodos = allTodos.map((t) => (t.id === id ? { ...t, is_completed: isCompleted } : t));
        updateDbStatus(sizeBytes);
        applyFilters();
        updateStats();
    } catch (err) {
        console.error('Erro ao atualizar tarefa:', err);
        showToast('Erro ao atualizar status da tarefa.', 'error');
    }
}

async function saveEdit(id, newTask, newPriority) {
    try {
        const { sizeBytes } = await window.TodoDB.update(id, newTask, newPriority);
        allTodos = allTodos.map((t) =>
            t.id === id ? { ...t, task: newTask, priority: newPriority } : t
        );
        editingId = null;
        updateDbStatus(sizeBytes);
        applyFilters();
        updateStats();
        showToast('Tarefa atualizada!', 'success');
    } catch (err) {
        console.error('Erro ao editar tarefa:', err);
        showToast('Erro ao salvar alterações.', 'error');
    }
}

async function deleteTodo(id) {
    try {
        const { sizeBytes } = await window.TodoDB.remove(id);
        allTodos = allTodos.filter((t) => t.id !== id);
        if (editingId === id) editingId = null;
        updateDbStatus(sizeBytes);
        applyFilters();
        updateStats();
        showToast('Tarefa excluída.', 'info');
    } catch (err) {
        console.error('Erro ao excluir tarefa:', err);
        showToast('Erro ao excluir tarefa.', 'error');
    }
}

async function clearCompletedTodos() {
    const completedCount = allTodos.filter((t) => t.is_completed).length;
    if (completedCount === 0) return;

    const confirmed = window.confirm(
        `Remover ${completedCount} ${completedCount === 1 ? 'tarefa concluída' : 'tarefas concluídas'}?`
    );
    if (!confirmed) return;

    try {
        const { removed, sizeBytes } = await window.TodoDB.clearCompleted();
        allTodos = allTodos.filter((t) => !t.is_completed);
        updateDbStatus(sizeBytes);
        applyFilters();
        updateStats();
        showToast(`${removed} ${removed === 1 ? 'tarefa removida' : 'tarefas removidas'}.`, 'info');
    } catch (err) {
        console.error('Erro ao limpar concluídas:', err);
        showToast('Erro ao limpar tarefas concluídas.', 'error');
    }
}

// EXPORTAR E IMPORTAR ARQUIVO .SQLITE
function exportDatabase() {
    try {
        const binary = window.TodoDB.exportBinary();
        const blob = new Blob([binary], { type: 'application/x-sqlite3' });
        const url = URL.createObjectURL(blob);

        const today = new Date().toISOString().slice(0, 10);
        const link = document.createElement('a');
        link.href = url;
        link.download = `minhas-tarefas-${today}.sqlite`;
        document.body.appendChild(link);
        link.click();
        link.remove();

        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast('Banco .sqlite exportado com sucesso!', 'success');
    } catch (err) {
        console.error('Erro ao exportar SQLite:', err);
        showToast('Não foi possível exportar o banco.', 'error');
    }
}

async function importDatabaseFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const { count, sizeBytes, todos } = await window.TodoDB.importBinary(bytes);

        allTodos = todos;
        editingId = null;
        updateDbStatus(sizeBytes);
        applyFilters();
        updateStats();
        showToast(
            `Banco importado! ${count} ${count === 1 ? 'tarefa carregada' : 'tarefas carregadas'}.`,
            'success'
        );
    } catch (err) {
        console.error('Erro ao importar SQLite:', err);
        showToast(err.message || 'Erro ao importar arquivo .sqlite.', 'error');
    }
}

// TEMA CLARO / ESCURO
function applyTheme(theme) {
    const isDark = theme === 'dark';
    document.body.classList.toggle('dark-theme', isDark);
    themeIconEl.textContent = isDark ? '☀️' : '🌙';
    themeToggleBtn.setAttribute(
        'aria-label',
        isDark ? 'Alternar para modo claro' : 'Alternar para modo escuro'
    );
    themeToggleBtn.title = isDark ? 'Modo claro' : 'Modo escuro';
    if (metaThemeColor) {
        metaThemeColor.setAttribute('content', isDark ? '#0b1120' : '#4f46e5');
    }
    localStorage.setItem('theme', theme);
}

function initTheme() {
    const savedTheme = localStorage.getItem('theme');
    const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(savedTheme || (systemPrefersDark ? 'dark' : 'light'));
}

// PWA SERVICE WORKER E INSTALAÇÃO
function registerServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.protocol === 'http:')) {
        navigator.serviceWorker.register('./sw.js').catch((err) => {
            console.warn('Service Worker não registrado:', err);
        });
    }
}

window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    if (installAppBtn) {
        installAppBtn.classList.remove('hidden');
    }
});

window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    if (installAppBtn) {
        installAppBtn.classList.add('hidden');
    }
    showToast('App instalado com sucesso!', 'success');
});

if (installAppBtn) {
    installAppBtn.addEventListener('click', async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        const { outcome } = await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        if (outcome === 'accepted') {
            installAppBtn.classList.add('hidden');
        }
    });
}

// EVENT LISTENERS
todoForm.addEventListener('submit', addTodo);
searchInput.addEventListener('input', applyFilters);
filterStatus.addEventListener('change', applyFilters);
filterPriority.addEventListener('change', applyFilters);
clearCompletedBtn.addEventListener('click', clearCompletedTodos);

exportDbBtn.addEventListener('click', exportDatabase);
importDbBtn.addEventListener('click', () => importDbInput.click());
importDbInput.addEventListener('change', importDatabaseFile);

themeToggleBtn.addEventListener('click', () => {
    const nextTheme = document.body.classList.contains('dark-theme') ? 'light' : 'dark';
    applyTheme(nextTheme);
});

// INICIALIZAÇÃO
document.addEventListener('DOMContentLoaded', async () => {
    initTheme();
    registerServiceWorker();

    try {
        const { sizeBytes } = await window.TodoDB.init();
        allTodos = window.TodoDB.getAll();
        loadingIndicator.classList.add('hidden');
        updateDbStatus(sizeBytes);
        applyFilters();
        updateStats();
    } catch (err) {
        console.error('Erro ao inicializar SQLite:', err);
        loadingIndicator.innerHTML = '';
        const errSpan = document.createElement('span');
        errSpan.className = 'error-message';
        errSpan.textContent = err.message || 'Erro ao carregar o banco SQLite.';
        loadingIndicator.appendChild(errSpan);
        updateDbStatus(0, 'Erro ao carregar SQLite');
        exportDbBtn.disabled = true;
        importDbBtn.disabled = true;
    }
});
