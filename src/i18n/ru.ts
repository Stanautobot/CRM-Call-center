import type { Dictionary } from "./de";

export const ru: Dictionary = {
  app: { name: "CRM колл-центра" },
  nav: { workspace: "Рабочее место", supervisor: "Супервайзер", admin: "Администрирование", logout: "Выйти" },
  login: {
    title: "Вход",
    email: "E-mail",
    password: "Пароль",
    submit: "Войти",
    error: "Неверный e-mail или пароль.",
    demoHint: "Демо-доступы (пароль: demo1234)",
  },
  roles: { AGENT: "Оператор", SUPERVISOR: "Супервайзер", ADMIN: "Администратор" },
  status: { AVAILABLE: "Свободен", ON_CALL: "На звонке", WRAP_UP: "Постобработка", PAUSE: "Пауза", OFFLINE: "Не в сети" },
  agent: {
    title: "Моё рабочее место",
    welcome: "Добро пожаловать, {name}",
    myTasks: "Мои открытые перезвоны",
    myTickets: "Мои открытые обращения",
    comingSoon: "Поиск контактов, click-to-call и форма результата появятся в фазе 2.",
  },
  supervisor: {
    title: "Обзор супервайзера",
    agents: "Операторы",
    openTickets: "Открытые обращения",
    activeCampaigns: "Активные кампании",
    contacts: "Контакты",
  },
  admin: { title: "Администрирование", users: "Пользователи", name: "Имя", email: "E-mail", role: "Роль", extension: "Внутр. номер" },
  common: { language: "Язык", forbidden: "Нет доступа к этой странице.", empty: "Нет записей." },
};
