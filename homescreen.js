const STORAGE_KEYS = {
  todos: "todos",
  blockedSites: "blockedSites",
  theme: "theme"
};

const state = {
  todos: [],
  blockedSites: [],
  theme: "auto",
  draggedId: null
};

const el = {
  taskInput: document.getElementById("task-input"),
  addTask: document.getElementById("add-task"),
  todoList: document.getElementById("todo-list"),
  openSettings: document.getElementById("open-settings"),
  closeSettings: document.getElementById("close-settings"),
  settingsPanel: document.getElementById("settings-panel"),
  backdrop: document.getElementById("backdrop"),
  websiteInput: document.getElementById("website-input"),
  addWebsite: document.getElementById("add-website"),
  websiteList: document.getElementById("website-list"),
  todoTemplate: document.getElementById("todo-item-template")
};

const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function normalizeSite(input) {
  const trimmed = input.trim();
  if (!trimmed) return "";

  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const url = new URL(withProtocol);
    return url.hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

function normalizeTaskLink(input) {
  const trimmed = input.trim();
  if (!trimmed) return "";
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    return new URL(withProtocol).href;
  } catch {
    return "";
  }
}

function sortTodosByDone() {
  const open = [];
  const done = [];

  for (const todo of state.todos) {
    if (todo.done) {
      done.push(todo);
    } else {
      open.push(todo);
    }
  }

  state.todos = [...open, ...done];
}

async function loadState() {
  const result = await chrome.storage.local.get(Object.values(STORAGE_KEYS));
  state.todos = Array.isArray(result[STORAGE_KEYS.todos]) ? result[STORAGE_KEYS.todos] : [];
  state.blockedSites = Array.isArray(result[STORAGE_KEYS.blockedSites]) ? result[STORAGE_KEYS.blockedSites] : [];
  state.theme = ["light", "dark", "auto"].includes(result[STORAGE_KEYS.theme]) ? result[STORAGE_KEYS.theme] : "auto";
  sortTodosByDone();
}

async function persist() {
  await chrome.storage.local.set({
    [STORAGE_KEYS.todos]: state.todos,
    [STORAGE_KEYS.blockedSites]: state.blockedSites,
    [STORAGE_KEYS.theme]: state.theme
  });
}

function applyTheme() {
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const resolved = state.theme === "auto" ? (prefersDark ? "dark" : "light") : state.theme;
  document.body.classList.toggle("dark", resolved === "dark");

  document.querySelectorAll('input[name="theme"]').forEach((input) => {
    input.checked = input.value === state.theme;
  });
}

function closeAllTaskDropdowns() {
  el.todoList.querySelectorAll(".item-dropdown").forEach((dropdown) => {
    dropdown.hidden = true;
    dropdown.querySelectorAll(".dropdown-panel").forEach((panel) => {
      panel.hidden = true;
    });
    dropdown.closest(".todo-item")?.classList.remove("dropdown-open");
  });
}

function clearDropIndicators() {
  el.todoList.querySelectorAll(".todo-item").forEach((item) => {
    item.classList.remove("drop-before", "drop-after");
  });
}

function updateAddButtonsState() {
  el.addTask.disabled = el.taskInput.value.trim().length === 0;
  el.addWebsite.disabled = el.websiteInput.value.trim().length === 0;
}

function renderTodos() {
  el.todoList.innerHTML = "";
  if (state.todos.length === 0) {
    const empty = document.createElement("li");
    empty.className = "empty-state";
    empty.textContent = "No tasks yet. Add one to get started.";
    el.todoList.append(empty);
    return;
  }

  for (const todo of state.todos) {
    const node = el.todoTemplate.content.firstElementChild.cloneNode(true);
    node.draggable = false;
    node.dataset.id = todo.id;
    node.classList.toggle("done", Boolean(todo.done));
    const dragHandle = node.querySelector(".drag-handle");
    const linkButton = node.querySelector(".link-btn");
    const trashButton = node.querySelector(".trash-btn");
    const dropdown = node.querySelector(".item-dropdown");
    const linkDropdown = node.querySelector(".link-dropdown");
    const deleteDropdown = node.querySelector(".delete-dropdown");
    const linkInput = node.querySelector(".link-input");
    const linkSave = node.querySelector(".link-save");
    const linkRemove = node.querySelector(".link-remove");
    const deleteConfirm = node.querySelector(".delete-confirm");
    const cancelButtons = node.querySelectorAll(".dropdown-cancel");

    const textButton = node.querySelector(".task-text");
    textButton.textContent = todo.text;
    textButton.classList.toggle("linked", Boolean(todo.link));

    if (todo.link) {
      textButton.title = `Open link: ${todo.link}`;
    }

    textButton.addEventListener("click", (event) => {
      event.stopPropagation();
      if (!todo.link) return;
      chrome.tabs.update({ url: todo.link });
    });

    const checkbox = node.querySelector(".task-check");
    checkbox.checked = Boolean(todo.done);
    checkbox.addEventListener("click", (event) => event.stopPropagation());
    checkbox.addEventListener("change", async (event) => {
      event.stopPropagation();
      todo.done = checkbox.checked;
      sortTodosByDone();
      await persist();
      renderTodos();
    });

    const closeDropdown = () => {
      dropdown.hidden = true;
      linkDropdown.hidden = true;
      deleteDropdown.hidden = true;
      node.classList.remove("dropdown-open");
    };

    const openDropdown = (type) => {
      closeAllTaskDropdowns();
      dropdown.hidden = false;
      linkDropdown.hidden = type !== "link";
      deleteDropdown.hidden = type !== "delete";
      node.classList.add("dropdown-open");
      if (type === "link") {
        linkInput.value = todo.link || "";
        requestAnimationFrame(() => linkInput.focus());
      }
    };

    linkButton.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!dropdown.hidden && !linkDropdown.hidden) {
        closeDropdown();
        return;
      }
      openDropdown("link");
    });

    trashButton.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!dropdown.hidden && !deleteDropdown.hidden) {
        closeDropdown();
        return;
      }
      openDropdown("delete");
    });

    linkSave.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      const value = linkInput.value;
      const normalized = normalizeTaskLink(value);
      if (value.trim() && normalized === "") {
        window.alert("Please enter a valid URL.");
        return;
      }
      todo.link = normalized;
      await persist();
      renderTodos();
    });

    linkRemove.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      todo.link = "";
      await persist();
      renderTodos();
    });

    deleteConfirm.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      state.todos = state.todos.filter((entry) => entry.id !== todo.id);
      await persist();
      renderTodos();
    });

    cancelButtons.forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        closeDropdown();
      });
    });

    dropdown.addEventListener("click", (event) => {
      event.stopPropagation();
    });

    linkInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        linkSave.click();
      } else if (event.key === "Escape") {
        event.preventDefault();
        closeDropdown();
      }
    });

    dragHandle.addEventListener("mousedown", () => {
      node.draggable = true;
    });

    dragHandle.addEventListener("mouseup", () => {
      if (!state.draggedId) node.draggable = false;
    });

    dragHandle.addEventListener("mouseleave", () => {
      if (!state.draggedId) node.draggable = false;
    });

    node.addEventListener("dragstart", (event) => {
      if (!node.draggable) {
        event.preventDefault();
        return;
      }
      state.draggedId = todo.id;
      node.classList.add("dragging");
    });

    node.addEventListener("dragend", () => {
      state.draggedId = null;
      node.draggable = false;
      node.classList.remove("dragging");
      clearDropIndicators();
      renderTodos();
    });

    node.addEventListener("dragover", (event) => {
      event.preventDefault();
      const rect = node.getBoundingClientRect();
      const dropAfter = event.clientY > rect.top + rect.height / 2;
      clearDropIndicators();
      node.classList.add(dropAfter ? "drop-after" : "drop-before");
    });

    node.addEventListener("dragleave", () => {
      node.classList.remove("drop-before", "drop-after");
    });

    node.addEventListener("drop", async (event) => {
      event.preventDefault();
      const moveAfter = node.classList.contains("drop-after");
      clearDropIndicators();

      if (!state.draggedId || state.draggedId === todo.id) return;

      const from = state.todos.findIndex((entry) => entry.id === state.draggedId);
      const targetIndex = state.todos.findIndex((entry) => entry.id === todo.id);
      if (from < 0 || targetIndex < 0) return;

      let insertIndex = targetIndex + (moveAfter ? 1 : 0);

      const [moved] = state.todos.splice(from, 1);
      if (from < insertIndex) {
        insertIndex -= 1;
      }
      state.todos.splice(insertIndex, 0, moved);
      sortTodosByDone();
      await persist();
      renderTodos();
    });

    el.todoList.append(node);
  }
}

function renderBlockedSites() {
  el.websiteList.innerHTML = "";

  for (const site of state.blockedSites) {
    const li = document.createElement("li");
    li.className = "site-item";

    const text = document.createElement("span");
    text.textContent = site;

    const remove = document.createElement("button");
    remove.className = "icon-btn trash-btn";
    remove.title = "Delete website";
    remove.setAttribute("aria-label", "Delete website");
    remove.innerHTML = `
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3 6h18"></path>
        <path d="M8 6V4h8v2"></path>
        <path d="M19 6l-1 14H6L5 6"></path>
        <line x1="10" y1="11" x2="10" y2="17"></line>
        <line x1="14" y1="11" x2="14" y2="17"></line>
      </svg>
    `;
    remove.addEventListener("click", async () => {
      state.blockedSites = state.blockedSites.filter((entry) => entry !== site);
      await persist();
      renderBlockedSites();
    });

    li.append(text, remove);
    el.websiteList.append(li);
  }
}

function openSettings() {
  el.settingsPanel.classList.add("open");
  el.settingsPanel.setAttribute("aria-hidden", "false");
  el.backdrop.hidden = false;
}

function closeSettings() {
  el.settingsPanel.classList.remove("open");
  el.settingsPanel.setAttribute("aria-hidden", "true");
  el.backdrop.hidden = true;
}

function bindEvents() {
  el.addTask.addEventListener("click", async () => {
    if (el.addTask.disabled) return;
    const text = el.taskInput.value.trim();
    if (!text) return;

    state.todos.unshift({
      id: uid(),
      text,
      done: false,
      link: ""
    });
    el.taskInput.value = "";
    updateAddButtonsState();
    await persist();
    renderTodos();
  });

  el.taskInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      el.addTask.click();
    }
  });
  el.taskInput.addEventListener("input", updateAddButtonsState);

  el.openSettings.addEventListener("click", openSettings);
  el.closeSettings.addEventListener("click", closeSettings);
  el.backdrop.addEventListener("click", closeSettings);
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".todo-item")) {
      closeAllTaskDropdowns();
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeAllTaskDropdowns();
    }
  });

  el.addWebsite.addEventListener("click", async () => {
    if (el.addWebsite.disabled) return;
    const site = normalizeSite(el.websiteInput.value);
    if (!site) {
      window.alert("Please enter a valid website.");
      return;
    }

    if (!state.blockedSites.includes(site)) {
      state.blockedSites.push(site);
      state.blockedSites.sort((a, b) => a.localeCompare(b));
      await persist();
      renderBlockedSites();
    }

    el.websiteInput.value = "";
    updateAddButtonsState();
  });

  el.websiteInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      el.addWebsite.click();
    }
  });
  el.websiteInput.addEventListener("input", updateAddButtonsState);

  document.querySelectorAll('input[name="theme"]').forEach((radio) => {
    radio.addEventListener("change", async (event) => {
      const selected = event.target.value;
      if (!["light", "dark", "auto"].includes(selected)) return;

      state.theme = selected;
      applyTheme();
      await persist();
    });
  });

  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (state.theme === "auto") {
      applyTheme();
    }
  });
}

async function init() {
  await loadState();
  applyTheme();
  renderTodos();
  renderBlockedSites();
  bindEvents();
  updateAddButtonsState();
}

init();
