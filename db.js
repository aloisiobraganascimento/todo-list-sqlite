/**
 * Camada de banco de dados SQLite no navegador (sql.js)
 * com persistência automática em IndexedDB e Exportação/Importação de arquivos .sqlite.
 */
(function (global) {
    'use strict';

    const IDB_NAME = 'TodoListSQLiteStorage';
    const IDB_VERSION = 1;
    const IDB_STORE = 'sqliteFiles';
    const IDB_KEY = 'todos_main_db';
    const SQL_WASM_BASE = 'https://cdn.jsdelivr.net/npm/sql.js@1/dist/';
    const VALID_PRIORITIES = new Set(['Baixa', 'Média', 'Alta']);

    let SQL = null;
    let db = null;
    let storageMode = 'indexeddb';

    function openIndexedDB() {
        return new Promise((resolve, reject) => {
            if (!('indexedDB' in global)) {
                reject(new Error('IndexedDB indisponível neste navegador.'));
                return;
            }
            const request = global.indexedDB.open(IDB_NAME, IDB_VERSION);
            request.onupgradeneeded = () => {
                const idb = request.result;
                if (!idb.objectStoreNames.contains(IDB_STORE)) {
                    idb.createObjectStore(IDB_STORE);
                }
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error || new Error('Erro ao abrir IndexedDB.'));
        });
    }

    async function loadBinaryFromIndexedDB() {
        try {
            const idb = await openIndexedDB();
            return await new Promise((resolve, reject) => {
                const tx = idb.transaction(IDB_STORE, 'readonly');
                const store = tx.objectStore(IDB_STORE);
                const req = store.get(IDB_KEY);
                req.onsuccess = () => {
                    const result = req.result;
                    if (result instanceof Uint8Array) {
                        resolve(result);
                    } else if (result instanceof ArrayBuffer) {
                        resolve(new Uint8Array(result));
                    } else {
                        resolve(null);
                    }
                };
                req.onerror = () => reject(req.error);
                tx.oncomplete = () => idb.close();
            });
        } catch (err) {
            console.warn('IndexedDB indisponível, usando fallback em memória:', err);
            storageMode = 'memory';
            return null;
        }
    }

    async function saveBinaryToIndexedDB(binary) {
        if (storageMode === 'memory') return false;
        try {
            const idb = await openIndexedDB();
            await new Promise((resolve, reject) => {
                const tx = idb.transaction(IDB_STORE, 'readwrite');
                const store = tx.objectStore(IDB_STORE);
                store.put(binary, IDB_KEY);
                tx.oncomplete = () => {
                    idb.close();
                    resolve();
                };
                tx.onerror = () => {
                    idb.close();
                    reject(tx.error);
                };
            });
            return true;
        } catch (err) {
            console.warn('Falha ao salvar no IndexedDB:', err);
            storageMode = 'memory';
            return false;
        }
    }

    function ensureSchema(database) {
        database.run(`
            CREATE TABLE IF NOT EXISTS todos (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                task TEXT NOT NULL,
                is_completed INTEGER NOT NULL DEFAULT 0,
                priority TEXT NOT NULL DEFAULT 'Média',
                created_at TEXT NOT NULL
            );
        `);
    }

    function normalizePriority(priority) {
        return VALID_PRIORITIES.has(priority) ? priority : 'Baixa';
    }

    async function persist() {
        if (!db) return 0;
        const binary = db.export();
        await saveBinaryToIndexedDB(binary);
        return binary.byteLength;
    }

    function queryRows(sql, params = []) {
        const stmt = db.prepare(sql);
        const rows = [];
        try {
            stmt.bind(params);
            while (stmt.step()) {
                rows.push(stmt.getAsObject());
            }
        } finally {
            stmt.free();
        }
        return rows;
    }

    function normalizeTodoRow(row) {
        return {
            id: Number(row.id),
            task: String(row.task ?? ''),
            is_completed: Boolean(Number(row.is_completed)),
            priority: normalizePriority(row.priority),
            created_at: row.created_at || new Date().toISOString()
        };
    }

    function isValidSQLiteHeader(bytes) {
        if (!(bytes instanceof Uint8Array) || bytes.length < 16) return false;
        const header = 'SQLite format 3\0';
        for (let i = 0; i < header.length; i++) {
            if (bytes[i] !== header.charCodeAt(i)) return false;
        }
        return true;
    }

    const TodoDB = {
        async init() {
            if (typeof global.initSqlJs !== 'function') {
                throw new Error(
                    'Não foi possível carregar o motor SQLite (sql.js). Verifique sua conexão na primeira abertura.'
                );
            }

            SQL = await global.initSqlJs({
                locateFile: (filename) => `${SQL_WASM_BASE}${filename}`
            });

            const savedBytes = await loadBinaryFromIndexedDB();

            if (savedBytes && isValidSQLiteHeader(savedBytes)) {
                try {
                    db = new SQL.Database(savedBytes);
                    ensureSchema(db);
                } catch (err) {
                    console.warn('Banco salvo corrompido, recriando:', err);
                    db = new SQL.Database();
                    ensureSchema(db);
                    await persist();
                }
            } else {
                db = new SQL.Database();
                ensureSchema(db);
                await persist();
            }

            return {
                sizeBytes: db.export().byteLength,
                storageMode
            };
        },

        getAll() {
            const rows = queryRows(
                'SELECT id, task, is_completed, priority, created_at FROM todos ORDER BY id DESC'
            );
            return rows.map(normalizeTodoRow);
        },

        async add(task, priority = 'Média') {
            const cleanTask = String(task).trim();
            const cleanPriority = normalizePriority(priority);
            const createdAt = new Date().toISOString();

            db.run(
                'INSERT INTO todos (task, is_completed, priority, created_at) VALUES (?, 0, ?, ?)',
                [cleanTask, cleanPriority, createdAt]
            );

            const idRows = queryRows('SELECT last_insert_rowid() AS id');
            const newId = Number(idRows[0]?.id);
            const sizeBytes = await persist();

            return {
                todo: {
                    id: newId,
                    task: cleanTask,
                    is_completed: false,
                    priority: cleanPriority,
                    created_at: createdAt
                },
                sizeBytes
            };
        },

        async toggle(id, isCompleted) {
            db.run('UPDATE todos SET is_completed = ? WHERE id = ?', [
                isCompleted ? 1 : 0,
                Number(id)
            ]);
            const sizeBytes = await persist();
            return { sizeBytes };
        },

        async update(id, task, priority) {
            const cleanTask = String(task).trim();
            const cleanPriority = normalizePriority(priority);
            db.run('UPDATE todos SET task = ?, priority = ? WHERE id = ?', [
                cleanTask,
                cleanPriority,
                Number(id)
            ]);
            const sizeBytes = await persist();
            return { sizeBytes };
        },

        async remove(id) {
            db.run('DELETE FROM todos WHERE id = ?', [Number(id)]);
            const sizeBytes = await persist();
            return { sizeBytes };
        },

        async clearCompleted() {
            const countRows = queryRows('SELECT COUNT(*) AS count FROM todos WHERE is_completed = 1');
            const removed = Number(countRows[0]?.count || 0);
            if (removed > 0) {
                db.run('DELETE FROM todos WHERE is_completed = 1');
            }
            const sizeBytes = await persist();
            return { removed, sizeBytes };
        },

        exportBinary() {
            if (!db) throw new Error('Banco de dados não inicializado.');
            return db.export();
        },

        getSizeBytes() {
            if (!db) return 0;
            return db.export().byteLength;
        },

        getStorageMode() {
            return storageMode;
        },

        async importBinary(bytes) {
            if (!SQL) throw new Error('Motor SQLite não inicializado.');
            if (!isValidSQLiteHeader(bytes)) {
                throw new Error('O arquivo selecionado não é um banco SQLite válido (.sqlite ou .db).');
            }

            let candidateDb = null;
            try {
                candidateDb = new SQL.Database(bytes);

                // Verifica se existe tabela "todos"
                const tableStmt = candidateDb.prepare(
                    "SELECT name FROM sqlite_master WHERE type='table' AND name='todos'"
                );
                let hasTodosTable = false;
                try {
                    hasTodosTable = tableStmt.step();
                } finally {
                    tableStmt.free();
                }

                if (!hasTodosTable) {
                    throw new Error('Este banco SQLite não contém a tabela "todos".');
                }

                // Valida colunas obrigatórias
                const colStmt = candidateDb.prepare('PRAGMA table_info(todos)');
                const columns = new Set();
                try {
                    while (colStmt.step()) {
                        const col = colStmt.getAsObject();
                        columns.add(col.name);
                    }
                } finally {
                    colStmt.free();
                }

                if (!columns.has('task')) {
                    throw new Error('A tabela "todos" não possui a coluna obrigatória "task".');
                }

                // Garante colunas opcionais caso seja um banco antigo/manual
                if (!columns.has('is_completed')) {
                    candidateDb.run('ALTER TABLE todos ADD COLUMN is_completed INTEGER NOT NULL DEFAULT 0');
                }
                if (!columns.has('priority')) {
                    candidateDb.run("ALTER TABLE todos ADD COLUMN priority TEXT NOT NULL DEFAULT 'Baixa'");
                }
                if (!columns.has('created_at')) {
                    candidateDb.run("ALTER TABLE todos ADD COLUMN created_at TEXT NOT NULL DEFAULT ''");
                }
            } catch (err) {
                if (candidateDb) candidateDb.close();
                throw err;
            }

            // Substitui o banco ativo com segurança
            if (db) db.close();
            db = candidateDb;

            const sizeBytes = await persist();
            const todos = this.getAll();
            return {
                count: todos.length,
                sizeBytes,
                todos
            };
        }
    };

    global.TodoDB = TodoDB;
})(window);
