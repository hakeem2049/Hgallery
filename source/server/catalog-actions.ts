const normalize=(v:any)=>String(v||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase();
export function categoryIds(value:any,categories:any[]){
 if(value===undefined)return [];
 if(!Array.isArray(value)||value.some(v=>typeof v!=='string')||value.length>100)throw Error('راجع أصناف المنتج');
 const ids=[...new Set(value)];
 if(ids.some(id=>!categories.some(c=>c.id===id)))throw Error('أحد الأصناف غير موجود؛ حدّث البيانات');
 return ids;
}
export function applyCatalog(s:any,action:string,p:any,stamp:any,admin:boolean){
 if(!admin)throw Object.assign(Error('إدارة الأصناف للمسؤول فقط'),{status:403});
 s.categories ||= [];
 if(action==='categoryCreate'||action==='categoryEdit'){
  const name=String(p.name||'').trim().replace(/\s+/g,' ');
  if(!name||name.length>80)throw Error('اسم الصنف من حرف إلى ٨٠ حرفًا');
  if(s.categories.some((c:any)=>c.id!==(action==='categoryEdit'?p.id:undefined)&&normalize(c.name)===normalize(name)))throw Error('الصنف موجود بالفعل');
  if(action==='categoryCreate'){s.categories.push({...stamp,name});return null;}
  const c=s.categories.find((c:any)=>c.id===p.id);if(!c)throw Error('الصنف غير موجود');
  const before={...c};Object.assign(c,{name,editedAt:stamp.at,editedByName:stamp.byName});return before;
 }
 if(action==='categoryDelete'){
  const c=s.categories.find((c:any)=>c.id===p.id);if(!c)throw Error('الصنف غير موجود');
  const products=s.products.filter((x:any)=>x.categoryIds?.includes(p.id));
  const before={category:{...c},products:structuredClone(products)};
  for(const product of products){product.categoryIds=product.categoryIds.filter((id:string)=>id!==p.id);product.editedAt=stamp.at;product.editedByName=stamp.byName;}
  s.categories=s.categories.filter((c:any)=>c.id!==p.id);return before;
 }
 if(action==='catalogAssign'){
  const ids=categoryIds(p.categoryIds,s.categories);
  if(!Array.isArray(p.productIds)||!p.productIds.length||p.productIds.length>1000||p.productIds.some((id:any)=>typeof id!=='string'||!s.products.some((x:any)=>x.id===id)))throw Error('اختار منتجات موجودة، بحد أقصى ١٠٠٠ منتج');
  if(!['add','replace'].includes(p.mode))throw Error('اختار طريقة توزيع الأصناف');
  if(p.mode==='add'&&!ids.length)throw Error('اختار صنفًا واحدًا على الأقل');
  const products=s.products.filter((x:any)=>p.productIds.includes(x.id));const before=structuredClone(products);
  for(const product of products){product.categoryIds=p.mode==='replace'?ids:[...new Set([...(product.categoryIds||[]),...ids])];product.editedAt=stamp.at;product.editedByName=stamp.byName;}
  return before;
 }
 throw Error('طلب أصناف غير معروف');
}
