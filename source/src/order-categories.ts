import {catalogText} from './catalog-utils';
// Legacy invoices store names; resolve their current catalog categories too.
export function orderCategoryItems(items:any[],products:any[],categories:any[],category='all'){
 const valid=new Set(categories.map(c=>c.id));
 return items.filter(item=>{
  if(category==='all')return true;
  const product=(item.productId?products.find(p=>p.id===item.productId):undefined)||products.find(p=>catalogText(p.name)===catalogText(item.name));
  const ids=(product?.categoryIds||item.categoryIds||[]).filter((id:string)=>valid.has(id));
  return category==='unassigned'?!ids.length:ids.includes(category);
 });
}
