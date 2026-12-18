import {writeFileSync} from 'node:fs'
const id='07-inventory'
const save=(suffix,data)=>writeFileSync(new URL('../'+id+'.'+suffix+'.json',import.meta.url),JSON.stringify(data,null,2)+'\n')
const rows=[
[0,1.64,'Sau khi hàng hóa được nhập kho,','Once goods are received,'],
[1.7,5.59,'doanh nghiệp có thể theo dõi tình trạng tồn kho trực tiếp trên Mini ERP.','you can track stock levels\ndirectly in Mini ERP.'],
[6.2,8.63,'Hệ thống không chỉ hiển thị số lượng tồn thực tế,','You can see how much stock is on hand,'],
[8.78,10.99,'mà còn phân biệt số lượng đang được giữ chỗ','how much is reserved,'],
[11.1,12.58,'và số lượng còn khả dụng.','and what’s available.'],
[13.03,15.85,'Ví dụ, trong kho đang có sáu thiết bị chuyển mạch,','For example, six switches are in stock,'],
[16,19.12,'nhưng ba thiết bị đã được giữ chỗ cho một phiếu xuất kho.','but three are reserved for a goods issue.'],
[19.5,22,'Khi đó, số lượng còn khả dụng là ba.','That leaves three available.'],
[22.34,24.98,'Người dùng cũng có thể tra cứu tồn kho theo sản phẩm,','You can also look up stock by product,'],
[25.12,27.5,'kho lưu trữ và nguồn gốc hàng hóa.','warehouse and source.'],
[27.8,30.92,'Nhờ đó, các bộ phận có thể chủ động nắm bắt khả năng cung ứng,','Teams can see what they can supply,'],
[31.05,32.95,'hạn chế tình trạng phân bổ trùng lặp','avoid double allocation'],
[33.06,35.32,'và đưa ra quyết định xuất hàng phù hợp.','and decide what to issue.']]
save('cues',{audioOffset:.3,cues:rows.map(([start,end,vi,en])=>({start,end,vi,en}))})
const beats=[['overview',0],['measures',6.4],['rack',13.3],['proof',17.9],['result',19.9],['lookup',22.5],['supply',27.9],['decision',31.3]]
save('timeline',{id,output:id,audio:'source/audio/vi/ElevenLabs_Mark_07-inventory.mp3',cues:'scenes/'+id+'.cues.json',burnSubtitles:'en',fade:1/30,segments:beats.map(([name,t],i)=>({motion:'scenes/'+id+'/'+name+'.html',duration:(Math.round(30*((beats[i+1]?.[1]??35.9)-t))+(i<7?1:0))/30}))})
