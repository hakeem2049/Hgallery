export function applyProductBulk(s:any,p:any,stamp:any,admin:boolean){
 if(!admin)throw Object.assign(Error('تعديل المنتجات للمسؤول فقط'),{status:403});
 if(!Array.isArray(p.productIds)||!p.productIds.length||p.productIds.some((id:any)=>typeof id!=='string'))throw Error('حدد المنتجات أولًا');
 const ids=new Set(p.productIds),products=s.products.filter((x:any)=>ids.has(x.id));
 if(products.length!==ids.size)throw Error('بعض المنتجات لم تعد موجودة؛ حدّث البيانات');
 if(!['delete','hide','show','offer','removeOffer'].includes(p.operation))throw Error('إجراء غير صحيح');
 if(p.operation==='delete'&&p.confirmation!=='حذف')throw Error('اكتب حذف لتأكيد حذف المنتجات');
 if(p.operation==='offer'&&(!['percent','amount'].includes(p.kind)||!['retail','wholesale','both'].includes(p.target)||typeof p.value!=='number'||!Number.isFinite(p.value)||p.value<=0||(p.kind==='percent'&&p.value>100)||p.value>1e10))throw Error('راجع قيمة العرض ونوع السعر');
 const before=structuredClone(products);
 if(p.operation==='delete'){s.products=s.products.filter((x:any)=>!ids.has(x.id));return before;}
 for(const product of products){
  if(p.operation==='hide'||p.operation==='show')product.hidden=p.operation==='hide';
  else {
   if(product.offer?.original){
    const original=product.offer.original;product.retail=original.retail;product.wholesale=original.wholesale;
    for(const v of product.variants||[]){const old=original.variants?.find((x:any)=>x.id===v.id);if(old){v.retail=old.retail;v.wholesale=old.wholesale;}}
    delete product.offer;
   }
   if(p.operation==='offer'){
    const original={retail:product.retail,wholesale:product.wholesale,variants:(product.variants||[]).map((v:any)=>({id:v.id,retail:v.retail,wholesale:v.wholesale}))};
    for(const row of [product,...(product.variants||[])])for(const key of p.target==='both'?['retail','wholesale']:[p.target]){
     const price=Number(row[key]||0);row[key]=Math.max(0,Math.round(p.kind==='percent'?price*(100-p.value)/100:price-p.value));
    }
    product.offer={kind:p.kind,value:p.value,target:p.target,original};
   }
  }
  product.editedAt=stamp.at;product.editedByName=stamp.byName;
 }
 return before;
}
