/* HeroWorks – Draft 2 settings. Edit this file to match the real garage.
   Everything marked GUESS is a placeholder that the garage should confirm. */
(() => {
  'use strict';
  window.HW = Object.assign(window.HW || {}, {
    CONFIG: {
      /* Staff dashboard PIN (staff.html). DEMO ONLY: it is visible in this file, so it is not real security.
         A real deployment must use proper staff accounts on a server. */
      staffPin: '1234',

      /* Number of work bays. Used to decide when an appointment slot is full. GUESS */
      bays: 4,

      /* Working hours (24h clock). Progress and "ready by" times only count these hours. GUESS */
      workHours: { start: 9, end: 20, fridayStart: 16 },

      /* Days ahead a customer can book. */
      bookingDays: 30,

      /* When true the app fills itself with example customers and jobs the first time it opens,
         and shows a "DEMO" pill. Set to false when the garage starts using it for real. */
      demoMode: true,

      /* Closed days (holidays, Eid…) as 'YYYY-MM-DD'. Editable in the owner back office. */
      closedDates: [],

      /* "About us" text shown on the home page (empty for now). Editable in the owner back office. */
      about: {
        ar: 'هيرو ووركس مركز متخصص في العناية بالسيارات وتعديلها في الكويت. نقدّم الغسيل والبوليش وحماية الطلاء والعزل الحراري والداش كام والصبغ والحدادة والبرمجة والصيانة تحت سقف واحد.\n\nتختار سيارتك فنعرض لك السعر الدقيق والمدة، وتحجز موعدك أونلاين وتتابع سيارتك خطوة بخطوة من جوالك.',
        en: 'HeroWorks is a car care and modification centre in Kuwait. We do washing, polishing, paint protection, thermal tint, dash cams, paint and bodywork, programming and maintenance under one roof.\n\nYou pick your car and see the exact price and time, book online, and follow your car step by step from your phone.'
      },

      /* Printed at the top of every receipt. Editable in the owner back office (Settings > Receipt details). GUESS: fill in the real details. */
      business: { nameAr: 'هيرو ووركس', nameEn: 'HeroWorks', addressAr: '', addressEn: '', phone: '+965 9740 9444', licence: '', noteAr: 'شكراً لثقتكم بهيرو ووركس.', noteEn: 'Thank you for choosing HeroWorks.' }
    }
  });

  /* Settings the owner changes in the owner back office are saved in the browser and laid over the defaults above. */
  const HW = window.HW, KEY = 'hw3_settings';
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const apply = (ov) => {
    const C = HW.CONFIG;
    Object.keys(ov).forEach((k) => {
      if (k === 'workHours' || k === 'about' || k === 'business') C[k] = { ...C[k], ...ov[k] };
      else C[k] = ov[k];
    });
  };
  apply(read());
  HW.saveSettings = (patch) => { const ov = { ...read(), ...patch }; localStorage.setItem(KEY, JSON.stringify(ov)); apply(patch); };
})();
