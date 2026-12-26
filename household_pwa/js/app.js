const $=id=>document.getElementById(id);
const COLORS=["#5279c7","#55a88d","#e6ad59","#d97878","#8b79bd","#75a9c7","#a5b36b","#b2a4a0","#d18ab2","#8c9aa8"];
const yen=n=>"¥"+Number(n||0).toLocaleString("ja-JP");

function todayISO(){
  const d=new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}

function thisMonth(){
  return todayISO().slice(0,7);
}

function requireHouseholdId(){
  if(!window.currentHouseholdId){
    throw new Error("世帯情報が確認できません。再ログインしてください。");
  }
  return window.currentHouseholdId;
}

// 定期項目を取得
async function getRecurringItems(){
  const householdId=requireHouseholdId();

  const {data,error}=await supabaseClient
    .from("recurring_items")
    .select("*")
    .eq("household_id",householdId)
    .order("created_at",{ascending:true});

  if(error) throw error;

  return data.map(row=>({
    id:row.id,
    name:row.name,
    type:row.type,
    category:row.category,
    amount:row.amount===null?null:Number(row.amount),
    startMonth:row.start_month,
    endMonth:row.end_month,
    active:row.active
  }));
}

// 定期項目を画面に表示
async function drawRecurringItems(){
  const list=$("recurringList");
  const items=await getRecurringItems();

  list.replaceChildren();

  if(!items.length){
    const p=document.createElement("p");
    p.className="empty-list";
    p.textContent="定期項目はまだありません";
    list.append(p);
    return;
  }

  items.forEach(item=>{
    const row=document.createElement("div");
    row.className="recurring-row";

    const info=document.createElement("div");
    info.className="recurring-info";

    const name=document.createElement("div");
    name.className="recurring-name";
    name.textContent=item.name;

    const detail=document.createElement("div");
    detail.className="recurring-detail";
    detail.textContent=
      `${item.type==="income"?"収入":"支出"}・${item.category}・`+
      `${item.amount===null?"毎月金額入力":"毎月自動登録"}`;

    const status=document.createElement("span");
    status.className="recurring-status";
    status.textContent=item.active?"有効":"停止中";

    if(!item.active){
      status.classList.add("inactive");
    }

    info.append(name,detail,status);

    const amount=document.createElement("div");
    amount.className="recurring-amount";
    amount.textContent=
      item.amount===null?"金額未設定":yen(item.amount);

    // 操作ボタン
const actions=document.createElement("div");
actions.className="recurring-actions";

// 編集ボタン
const editButton=document.createElement("button");
editButton.type="button";
editButton.textContent="編集";
editButton.addEventListener("click",()=>{
  $("recurringId").value=item.id;
  $("recurringName").value=item.name;
  $("recurringCategory").value=item.category;

  document.querySelector(
    `input[name="recurringType"][value="${item.type}"]`
  ).checked=true;

  $("recurringAmount").value=item.amount??"";
  $("recurringStartMonth").value=item.startMonth.slice(0,7);
  $("recurringEndMonth").value=item.endMonth
    ?item.endMonth.slice(0,7)
    :"";

  $("recurringForm").hidden=false;
  $("recurringName").focus();
});

// 停止・再開ボタン
const toggleButton=document.createElement("button");
toggleButton.type="button";
toggleButton.textContent=item.active?"停止":"再開";

// 削除ボタン
const deleteButton=document.createElement("button");
deleteButton.type="button";
deleteButton.textContent="削除";
deleteButton.className="delete";
// 停止・再開処理
toggleButton.addEventListener("click",async()=>{
  toggleButton.disabled=true;

  try{
    const {error}=await supabaseClient
      .from("recurring_items")
      .update({active:!item.active})
      .eq("id",item.id)
      .eq("household_id",requireHouseholdId());

    if(error) throw error;

    await refresh();

  }catch(error){
    console.error("Recurring item update failed:",error);
    alert("状態を変更できませんでした。");

  }finally{
    toggleButton.disabled=false;
  }
});

// 削除処理
deleteButton.addEventListener("click",async()=>{
  if(!confirm(
    `「${item.name}」を削除しますか？\n過去の明細は削除されません。`
  )) return;

  deleteButton.disabled=true;

  try{
    const {error}=await supabaseClient
      .from("recurring_items")
      .delete()
      .eq("id",item.id)
      .eq("household_id",requireHouseholdId());

    if(error) throw error;

    await refresh();

  }catch(error){
    console.error("Recurring item delete failed:",error);
    alert("削除できませんでした。");

  }finally{
    deleteButton.disabled=false;
  }
});
actions.append(editButton,toggleButton,deleteButton);

row.append(info,amount,actions);
list.append(row);
  });
}

// 選択月の毎月金額入力項目を表示
async function drawMonthlyRecurringItems(){
  const list=$("monthlyRecurringList");
  const msg=$("monthlyRecurringMessage");
  const month=$("monthPicker").value||thisMonth();
  const monthStart=month+"-01";

  list.replaceChildren();
  msg.textContent="";

  try{
    const householdId=requireHouseholdId();

    const items=await getRecurringItems();

    // 金額未設定かつ、選択月に有効な項目
    const targets=items.filter(item=>
      item.active&&
      item.amount===null&&
      item.startMonth<=monthStart&&
      (!item.endMonth||item.endMonth>=monthStart)
    );

    // 選択月に登録済みの項目を取得
    const {data:registered,error}=await supabaseClient
      .from("transactions")
      .select("recurring_item_id")
      .eq("household_id",householdId)
      .eq("recurring_month",monthStart);

    if(error) throw error;

    const registeredIds=new Set(
      registered.map(row=>row.recurring_item_id)
    );

    const pending=targets.filter(
      item=>!registeredIds.has(item.id)
    );

    if(!pending.length){
      const p=document.createElement("p");
      p.className="empty-list";
      p.textContent="未入力の項目はありません";
      list.append(p);
      return;
    }

    pending.forEach(item=>{
      const row=document.createElement("div");
      row.className="recurring-row";

      const name=document.createElement("div");
      name.className="recurring-name";
      name.textContent=item.name;

      const amount=document.createElement("input");
      amount.type="number";
      amount.min="1";
      amount.step="1";
      amount.placeholder="金額（円）";
      amount.inputMode="numeric";

      const button=document.createElement("button");
      button.type="button";
      button.className="secondary-button";
      button.textContent="登録";

      button.addEventListener("click",async()=>{
        const value=Number(amount.value);

        if(!Number.isSafeInteger(value)||value<=0){
          alert("正しい金額を入力してください。");
          return;
        }

        button.disabled=true;

        try{
          const {error}=await supabaseClient
            .from("transactions")
            .insert({
              household_id:householdId,
              transaction_date:monthStart,
              type:item.type,
              category:item.category,
              amount:value,
              memo:null,
              recurring_item_id:item.id,
              recurring_month:monthStart
            });

          if(error) throw error;

          await refresh();

        }catch(error){
          console.error("Monthly recurring registration failed:",error);
          alert("登録できませんでした。既に登録済みの場合は画面を再読み込みしてください。");

        }finally{
          button.disabled=false;
        }
      });

      row.append(name,amount,button);
      list.append(row);
    });

  }catch(error){
    console.error("Monthly recurring items failed:",error);
    msg.classList.add("error");
    msg.textContent="毎月入力項目を取得できませんでした。";
  }
}
// 定期項目フォームを初期状態にする
function resetRecurringForm(){
  $("recurringForm").reset();
  $("recurringId").value="";
  $("recurringStartMonth").value=thisMonth();
  $("recurringEndMonth").value="";
  $("recurringAmount").value="";

  document.querySelector(
    'input[name="recurringType"][value="expense"]'
  ).checked=true;
}

// 定期項目ボタンのクリック処理
document.addEventListener("click",event=>{

  // 追加ボタン
  if(event.target.closest("#addRecurringButton")){
    resetRecurringForm();
    $("recurringForm").hidden=false;
    $("recurringName").focus();
  }

  // キャンセルボタン
  if(event.target.closest("#cancelRecurringButton")){
    $("recurringForm").hidden=true;
    $("recurringForm").reset();
  }

});

// 定期項目を保存
$("recurringForm").addEventListener("submit",async event=>{
  event.preventDefault();

  const msg=$("recurringMessage");
  msg.className="message";
  msg.textContent="";

  const name=$("recurringName").value.trim();
  const category=$("recurringCategory").value.trim();
  const type=document.querySelector(
    'input[name="recurringType"]:checked'
  ).value;

  const amountValue=$("recurringAmount").value;
  const amount=amountValue===""?null:Number(amountValue);

  const startMonth=$("recurringStartMonth").value;
  const endMonth=$("recurringEndMonth").value;

  if(!name||!category||!startMonth||
     (amount!==null&&(!Number.isSafeInteger(amount)||amount<=0))||
     (endMonth&&endMonth<startMonth)){
    msg.classList.add("error");
    msg.textContent="入力内容を確認してください。";
    return;
  }

  const householdId=requireHouseholdId();
  const recurringId=$("recurringId").value;

  const record={
    household_id:householdId,
    name,
    category,
    type,
    amount,
    start_month:startMonth+"-01",
    end_month:endMonth?endMonth+"-01":null,
    active:true
  };

  const button=event.submitter;
  if(button) button.disabled=true;

  try{
    let result;

    if(recurringId){
      result=await supabaseClient
        .from("recurring_items")
        .update(record)
        .eq("id",recurringId)
        .eq("household_id",householdId);
    }else{
      result=await supabaseClient
        .from("recurring_items")
        .insert(record);
    }

    if(result.error) throw result.error;

    $("recurringForm").hidden=true;
    $("recurringForm").reset();

    msg.textContent="定期項目を保存しました。";

    await refresh();

  }catch(error){
    console.error("Recurring item save failed:",error);
    msg.classList.add("error");
    msg.textContent="保存できませんでした。入力内容や通信状態を確認してください。";

  }finally{
    if(button) button.disabled=false;
  }
});
async function getAll(){
  const householdId=requireHouseholdId();

  const {data,error}=await supabaseClient
    .from("transactions")
    .select("*")
    .eq("household_id",householdId)
    .order("transaction_date",{ascending:false});

  if(error) throw error;

  return data.map(row=>({
    id:row.id,
    date:row.transaction_date,
    type:row.type,
    category:row.category,
    amount:Number(row.amount),
    memo:row.memo||""
  }));
}

async function save(row){
  const householdId=requireHouseholdId();

  const {error}=await supabaseClient
    .from("transactions")
    .insert({
      household_id:householdId,
      transaction_date:row.date,
      type:row.type,
      category:row.category,
      amount:row.amount,
      memo:row.memo||null
    });

  if(error) throw error;
}
// 既存の収支明細を更新
async function updateTransaction(id,row){
  const householdId=requireHouseholdId();

  const {error}=await supabaseClient
    .from("transactions")
    .update({
      transaction_date:row.date,
      type:row.type,
      category:row.category,
      amount:row.amount,
      memo:row.memo||null
    })
    .eq("id",id)
    .eq("household_id",householdId);

  if(error) throw error;
}
async function remove(id){
  const householdId=requireHouseholdId();

  const {data,error}=await supabaseClient
    .from("transactions")
    .delete()
    .eq("id",id)
    .eq("household_id",householdId)
    .select("id");

  if(error) throw error;

  if(!data||data.length===0){
    throw new Error("削除対象が見つからないか、削除権限がありません。");
  }
}

async function replaceAll(rows){
  const householdId=requireHouseholdId();

  const records=rows.map(row=>({
    transaction_date:row.date,
    type:row.type,
    category:row.category,
    amount:row.amount,
    memo:row.memo||null
  }));

  const {error}=await supabaseClient.rpc(
    "replace_household_transactions",
    {
      p_household_id:householdId,
      p_rows:records
    }
  );

  if(error) throw error;
}
// 固定金額の定期項目を当月分だけ自動登録
async function ensureMonthlyRecurringTransactions(){
  try{
    const householdId=requireHouseholdId();
    const monthStart=thisMonth()+"-01";

    const items=await getRecurringItems();

    // 固定金額が設定されていて、当月有効な項目
    const targets=items.filter(item=>
      item.active&&
      item.amount!==null&&
      item.amount>0&&
      item.startMonth<=monthStart&&
      (!item.endMonth||item.endMonth>=monthStart)
    );

    for(const item of targets){
      const {error}=await supabaseClient
        .from("transactions")
        .insert({
          household_id:householdId,
          transaction_date:monthStart,
          type:item.type,
          category:item.category,
          amount:item.amount,
          memo:null,
          recurring_item_id:item.id,
          recurring_month:monthStart
        });

      // 既に登録済みなら正常扱い（二重登録防止）
      if(error&&error.code!=="23505"){
        throw error;
      }
    }

  }catch(error){
    console.error("Automatic recurring registration failed:",error);
  }
}
async function refresh(){
 await ensureMonthlyRecurringTransactions();

 const month=$("monthPicker").value||thisMonth();
 const all=await getAll();
 const rows=all.filter(x=>x.date.startsWith(month))
   .sort((a,b)=>b.date.localeCompare(a.date));

 const income=rows.filter(x=>x.type==="income")
   .reduce((s,x)=>s+x.amount,0);
 const expense=rows.filter(x=>x.type==="expense")
   .reduce((s,x)=>s+x.amount,0);
 const balance=income-expense;

 $("incomeTotal").textContent=yen(income);
 $("expenseTotal").textContent=yen(expense);
 $("balanceTotal").textContent=(balance>0?"+":"")+yen(balance);
 $("balanceTotal").style.color=balance<0?"var(--red)":"var(--blue)";
 $("savingsRate").textContent=`貯蓄率 ${income?(balance/income*100).toFixed(1):"0.0"}%`;

 drawCategory(rows);
 drawTrend(all,month);
 drawTransactions(rows);

 await drawRecurringItems();
 await drawMonthlyRecurringItems();
}
function drawCategory(rows){
 const totals=new Map();rows.filter(x=>x.type==="expense").forEach(x=>totals.set(x.category,(totals.get(x.category)||0)+x.amount));
 const entries=[...totals.entries()].sort((a,b)=>b[1]-a[1]),canvas=$("categoryCanvas"),ctx=canvas.getContext("2d"),rect=canvas.getBoundingClientRect(),dpr=devicePixelRatio||1;
 canvas.width=Math.max(1,Math.floor(rect.width*dpr));canvas.height=Math.max(1,Math.floor(rect.height*dpr));ctx.scale(dpr,dpr);ctx.clearRect(0,0,rect.width,rect.height);
 $("categoryEmpty").style.display=entries.length?"none":"block";$("categoryLegend").replaceChildren();if(!entries.length)return;
 const cx=rect.width/2,cy=rect.height/2,r=Math.min(rect.width,rect.height)*.37,total=entries.reduce((s,x)=>s+x[1],0);let a=-Math.PI/2;
 entries.forEach(([name,value],i)=>{const b=a+value/total*Math.PI*2;ctx.beginPath();ctx.moveTo(cx,cy);ctx.arc(cx,cy,r,a,b);ctx.closePath();ctx.fillStyle=COLORS[i%COLORS.length];ctx.fill();a=b;
 const item=document.createElement("span");item.className="legend-item";const sw=document.createElement("i");sw.className="swatch";sw.style.background=COLORS[i%COLORS.length];item.append(sw,document.createTextNode(`${name} ${Math.round(value/total*100)}%`));$("categoryLegend").append(item);});
 ctx.globalCompositeOperation="destination-out";ctx.beginPath();ctx.arc(cx,cy,r*.61,0,Math.PI*2);ctx.fill();ctx.globalCompositeOperation="source-over";
 ctx.fillStyle="#26364d";ctx.textAlign="center";ctx.textBaseline="middle";ctx.font="bold 14px sans-serif";ctx.fillText(yen(total),cx,cy);
}
function drawTrend(all,selected){
 const [y,m]=selected.split("-").map(Number),months=[];
 for(let i=5;i>=0;i--){const d=new Date(y,m-1-i,1);months.push(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`);}
 const data=months.map(key=>{const a=all.filter(x=>x.date.startsWith(key));return{label:`${Number(key.slice(5))}月`,income:a.filter(x=>x.type==="income").reduce((s,x)=>s+x.amount,0),expense:a.filter(x=>x.type==="expense").reduce((s,x)=>s+x.amount,0)};});
 const c=$("trendCanvas"),ctx=c.getContext("2d"),r=c.getBoundingClientRect(),dpr=devicePixelRatio||1;c.width=Math.max(1,Math.floor(r.width*dpr));c.height=Math.max(1,Math.floor(r.height*dpr));ctx.scale(dpr,dpr);ctx.clearRect(0,0,r.width,r.height);
 const l=48,right=10,top=14,bottom=32,w=r.width-l-right,h=r.height-top-bottom,max=Math.max(10000,...data.flatMap(x=>[x.income,x.expense]))*1.12;
 ctx.font="10px sans-serif";ctx.textAlign="right";ctx.textBaseline="middle";ctx.fillStyle="#8793a3";ctx.strokeStyle="#edf0f4";
 for(let i=0;i<=4;i++){const yy=top+h-i*h/4;ctx.beginPath();ctx.moveTo(l,yy);ctx.lineTo(r.width-right,yy);ctx.stroke();const v=max*i/4;ctx.fillText(v>=10000?`${Math.round(v/10000)}万`:"0",l-7,yy);}
 const group=w/data.length,bw=Math.min(19,group*.27);
 data.forEach((x,i)=>{const center=l+group*(i+.5),ih=x.income/max*h,eh=x.expense/max*h;ctx.fillStyle="#55a88d";ctx.fillRect(center-bw-2,top+h-ih,bw,ih);ctx.fillStyle="#df8585";ctx.fillRect(center+2,top+h-eh,bw,eh);ctx.fillStyle="#788597";ctx.textAlign="center";ctx.textBaseline="top";ctx.fillText(x.label,center,top+h+9);});
}
function drawTransactions(rows){
 const list=$("transactionList");list.replaceChildren();$("transactionCount").textContent=`${rows.length}件`;
 if(!rows.length){const p=document.createElement("p");p.className="empty-list";p.textContent="この月の明細はまだありません";list.append(p);return;}
 rows.forEach(row=>{const item=document.createElement("div");item.className="transaction-row";const date=document.createElement("span");date.className="tx-date";date.textContent=row.date.slice(5).replace("-","/");
 const desc=document.createElement("span");desc.className="tx-description";const cat=document.createElement("span");cat.className="tx-category";cat.textContent=row.category;desc.append(cat);
 if(row.memo){const memo=document.createElement("small");memo.className="tx-memo";memo.textContent=row.memo;desc.append(memo);}
 const amount=document.createElement("span");amount.className=`tx-amount ${row.type}`;amount.textContent=`${row.type==="income"?"+":"−"}${yen(row.amount)}`;
// 編集ボタン
const edit=document.createElement("button");
edit.className="edit-button";
edit.type="button";
edit.textContent="編集";

edit.addEventListener("click",()=>{
  $("entryDate").value=row.date;
  $("category").value=row.category;
  $("amount").value=row.amount;
  $("memo").value=row.memo||"";

  document.querySelector(
    `input[name="type"][value="${row.type}"]`
  ).checked=true;

  $("monthPicker").value=row.date.slice(0,7);

  $("entryForm").dataset.editId=row.id;

  $("entryForm").scrollIntoView({
    behavior:"smooth",
    block:"center"
  });
});
const del=document.createElement("button");
del.className="delete-button";
del.type="button";
del.textContent="×";
del.setAttribute("aria-label","明細を削除");

del.addEventListener("click",async()=>{
  if(!confirm("この明細を削除しますか？")) return;

  del.disabled=true;

  try{
    await remove(row.id);
    await refresh();

  }catch(error){
    console.error("Transaction delete failed:",error);
    alert("削除できませんでした。通信状態やログイン状態を確認してください。");

  }finally{
    del.disabled=false;
  }
});
 item.append(date,desc,amount,edit,del);list.append(item);});
}
$("entryForm").addEventListener("submit",async e=>{
  e.preventDefault();

  const msg=$("formMessage");
  msg.className="message";
  msg.textContent="";

  const date=$("entryDate").value;
  const category=$("category").value.trim();
  const amount=Number($("amount").value);
  const type=document.querySelector('input[name="type"]:checked').value;

  if(!date||!category||!Number.isSafeInteger(amount)||amount<=0){
    msg.classList.add("error");
    msg.textContent="日付・カテゴリ・金額を正しく入力してください。";
    return;
  }

  const submitButton=e.submitter;
  if(submitButton) submitButton.disabled=true;

  try{
    const row={
  date,
  type,
  category,
  amount,
  memo:$("memo").value.trim()
};

const editId=$("entryForm").dataset.editId;

if(editId){
  await updateTransaction(editId,row);
  msg.textContent="更新しました。";
}else{
  await save(row);
  msg.textContent="登録しました。";
}

$("entryForm").reset();
delete $("entryForm").dataset.editId;

$("monthPicker").value=date.slice(0,7);
$("amount").value="";
$("memo").value="";

    await refresh();

  }catch(error){
    console.error("Transaction save failed:",error);
    msg.classList.add("error");
    msg.textContent="登録できませんでした。通信状態やログイン状態を確認してください。";

  }finally{
    if(submitButton) submitButton.disabled=false;
  }
});
$("monthPicker").addEventListener("change",refresh);
function csvEscape(v){const s=String(v??"");return /[",\r\n]/.test(s)?`"${s.replace(/"/g,'""')}"`:s;}
function toCSV(rows){const head=["id","date","type","category","memo","amount"];return "\uFEFF"+[head,...rows.map(x=>head.map(k=>x[k]??""))].map(a=>a.map(csvEscape).join(",")).join("\r\n");}
$("exportButton").addEventListener("click",async()=>{
 const rows=await getAll(),blob=new Blob([toCSV(rows)],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");
 a.href=url;a.download=`household_${todayISO()}.csv`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);$("backupMessage").textContent=`${rows.length}件を書き出しました。`;
});
function parseCSV(text){
 const out=[];let row=[],cell="",quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'&&text[i+1]==='"'){cell+='"';i++;}else if(c==='"')quoted=false;else cell+=c;}
 else if(c==='"')quoted=true;else if(c===","){row.push(cell);cell="";}else if(c==="\n"){row.push(cell);out.push(row);row=[];cell="";}else if(c!=="\r")cell+=c;}
 if(cell.length||row.length){row.push(cell);out.push(row);}if(quoted)throw new Error("CSVの引用符が正しく閉じられていません。");return out;
}
$("importFile").addEventListener("change",async e=>{
 const file=e.target.files[0];if(!file)return;const msg=$("backupMessage");msg.className="message";msg.textContent="";
 try{
  const parsed=parseCSV((await file.text()).replace(/^\uFEFF/,""));if(!parsed.length)throw new Error("CSVが空です。");
  const header=parsed[0].map(x=>x.trim()),required=["date","type","category","amount"];
  if(!required.every(x=>header.includes(x)))throw new Error("列名が対応していません。アプリから書き出したCSVを使用してください。");
  const imported=[];
  for(const cells of parsed.slice(1)){if(cells.every(x=>!x.trim()))continue;const obj=Object.fromEntries(header.map((k,i)=>[k,cells[i]??""]));
   if(!/^\d{4}-\d{2}-\d{2}$/.test(obj.date)||!["income","expense"].includes(obj.type)||!obj.category.trim()||!Number.isSafeInteger(Number(obj.amount))||Number(obj.amount)<=0)throw new Error("CSV内に不正なデータ行があります。読み込みを中止しました。");
   imported.push({id:obj.id||uid(),date:obj.date,type:obj.type,category:obj.category,amount:Number(obj.amount),memo:obj.memo??obj.description??""});
  }
  if(!confirm(`${imported.length}件を読み込みます。\n現在のデータは置き換えられます。続けますか？`))return;
  await replaceAll(imported);await refresh();msg.textContent=`${imported.length}件を読み込みました。`;
 }catch(err){msg.classList.add("error");msg.textContent=err.message||"CSVを読み込めませんでした。";}finally{e.target.value="";}
});
let resizeTimer;window.addEventListener("resize",()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(refresh,150);});
(async function init(){
  $("monthPicker").value=thisMonth();
  $("entryDate").value=todayISO();

  if("serviceWorker" in navigator){
    try{
      await navigator.serviceWorker.register("./service-worker.js");
    }catch(err){
      console.warn("Service Worker registration failed",err);
    }
  }
})();
