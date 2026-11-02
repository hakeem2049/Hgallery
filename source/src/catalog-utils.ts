export const catalogText=(v:any)=>String(v??'').normalize('NFKC').toLocaleLowerCase().replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/[\u064B-\u065F\u0670ـ]/g,'').trim();
export function inCategory(product:any,category:string){return !category||category==='all'||(category==='unassigned'?!product.categoryIds?.length:product.categoryIds?.includes(category));}
export function catalogProducts(products:any[],categories:any[],category='all',query='',sort='name',price='retail'){
 const q=catalogText(query);const names=new Map(categories.map(c=>[c.id,c.name]));
 return products.filter(p=>inCategory(p,category)&&(!q||catalogText([p.name,...(p.categoryIds||[]).map((id:string)=>names.get(id)||'')].join(' ')).includes(q))).sort((a,b)=>{
  if(sort==='priceAsc'||sort==='priceDesc')return ((Number(a[price])||0)-(Number(b[price])||0))*(sort==='priceAsc'?1:-1)||String(a.name).localeCompare(String(b.name),'ar',{numeric:true});
  if(sort==='newest')return String(b.at||'').localeCompare(String(a.at||''));
  return String(a.name).localeCompare(String(b.name),'ar',{numeric:true});
 });
}
