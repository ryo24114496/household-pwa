const supabaseClient = window.supabase.createClient(
  window.SUPABASE_URL,
  window.SUPABASE_PUBLISHABLE_KEY
);

const authElement = id => document.getElementById(id);

let householdPromise = null;

function showAuthMessage(message, error = true) {
  const el = authElement("authMessage");
  el.textContent = message;
  el.style.color = error ? "#d94848" : "#23845b";
}

function showApp(visible) {
  authElement("authSection").hidden = visible;
  authElement("appSection").hidden = !visible;
}

async function ensureHousehold() {
  if (householdPromise) return householdPromise;

  householdPromise = (async () => {
    let { data, error } = await supabaseClient
      .from("household_members")
      .select("household_id")
      .limit(1)
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      const result = await supabaseClient.rpc(
        "create_household",
        { household_name: "マイ家計" }
      );

      if (result.error) throw result.error;

      const check = await supabaseClient
        .from("household_members")
        .select("household_id")
        .limit(1)
        .maybeSingle();

      if (check.error) throw check.error;
      data = check.data;
    }

    if (!data) {
      throw new Error("世帯情報を取得できませんでした。");
    }

    return data.household_id;
  })();

  try {
    return await householdPromise;
  } catch (error) {
    householdPromise = null;
    throw error;
  }
}

async function handleSession(session) {
  if (!session) {
    householdPromise = null;
    window.currentHouseholdId = null;
    showApp(false);
    window.dispatchEvent(new Event("household-cleared"));
    return;
  }

  try {
    showAuthMessage("ログイン情報を確認しています。", false);

    const householdId = await ensureHousehold();

    window.currentHouseholdId = householdId;

    showApp(true);

    window.dispatchEvent(
      new CustomEvent("household-ready", {
        detail: { householdId }
      })
    );

    await refresh();
    showAuthMessage("", false);

  } catch (error) {
    showApp(false);
    showAuthMessage(
      "初期設定に失敗しました。時間をおいて再度お試しください。"
    );
    console.error(error);
  }
}

authElement("loginForm").addEventListener("submit", async event => {
  event.preventDefault();

  const email = authElement("loginEmail").value.trim();
  const password = authElement("loginPassword").value;

  const button = event.submitter;
  if (button) button.disabled = true;

  showAuthMessage("ログインしています。", false);

  const { error } = await supabaseClient.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    showAuthMessage("ログインできませんでした。メールアドレスとパスワードを確認してください。");
    console.error(error);
  }

  if (button) button.disabled = false;
});

const logoutButton = document.createElement("button");
logoutButton.type = "button";
logoutButton.textContent = "ログアウト";
logoutButton.addEventListener("click", async () => {
  const { error } = await supabaseClient.auth.signOut();
  if (error) {
    alert("ログアウトできませんでした。");
    console.error(error);
  }
});

authElement("appSection").prepend(logoutButton);

supabaseClient.auth.onAuthStateChange((_event, session) => {
  setTimeout(() => {
    handleSession(session);
  }, 0);
});

(async () => {
  const { data, error } = await supabaseClient.auth.getSession();

  if (error) {
    showAuthMessage("ログイン状態を確認できませんでした。");
    return;
  }

  await handleSession(data.session);
})();
