CONFERE ; Gabarito das regras: roda as rotinas da API e escreve "secao|entrada|saida"
 ; SOMENTE numa copia do banco (ver gabarito.sh): "guia" e "consumo" gravam.
 IF $ZTRNLNM("CONFERE_COPIA")'=1 WRITE "recusado: nao e copia",! QUIT
 NEW parte SET parte=$PIECE($ZCMDLINE," ",1)
 USE $PRINCIPAL:(WIDTH=1048576:NOWRAP)
 DO @parte
 QUIT
ID(sub) ; percorre as encomendas
 NEW a,b,id SET (a,b,id)=""
 FOR  SET a=$ORDER(^EEN(a)) QUIT:a=""  FOR  SET b=$ORDER(^EEN(a,b)) QUIT:b=""  FOR  SET id=$ORDER(^EEN(a,b,id)) QUIT:id=""  DO @sub
 QUIT
base ;
 NEW ano,mes,dia,DAT,AS,i,c,f
 FOR ano=2004:1:2035 FOR mes=1:1:12 FOR dia=1:1:$SELECT(mes=2:28+(ano#4=0),mes=4!(mes=6)!(mes=9)!(mes=11):30,1:31) DO
 . SET DAT=$EXTRACT(100+dia,2,3)_$EXTRACT(100+mes,2,3)_ano DO SO^DS WRITE "semana|",ano,"-",$EXTRACT(100+mes,2,3),"-",$EXTRACT(100+dia,2,3),"|",AS,!
 FOR f=1,7777,9999,10000,10001,16543,19401,25000 FOR c=0,0.01,0.05,0.29,1.005,7.36,19.99,161.25,1234.56,98765.43 WRITE "indice|",c,";",f,"|",$$RAW^APIPRD(c,f,10000),!
 FOR f=7777,10000,16543,19401 DO BUILDJSON^APIPRD(.c,"",0,f,10000,"2601") WRITE "produtos|",f,"|",c,!
 QUIT
planilha ;
 DO ID("PLA") QUIT
PLA NEW httpargs,httprsp SET httpargs("id")=id DO planilha^APIPLANILHA WRITE "planilha|",id,"|",httprsp(1),! QUIT
fechada ; mesma planilha, simulando producao apurada (o campo 18 volta ao original)
 DO ID("FEC") QUIT
FEC NEW httpargs,httprsp,pe,v,q SET pe=^EEN(a,b,id),q=+$PIECE(pe,"^",5)
 FOR v=1:1:2 DO
 . SET $PIECE(^EEN(a,b,id),"^",18)=$SELECT(v=1:q*97\100,1:q*13\10+1)
 . IF v=2 SET $PIECE(^EEN(a,b,id),"^",23,25)="3^28^12"
 . SET httpargs("id")=id DO planilha^APIPLANILHA WRITE "fechada|",id,";",v,"|",httprsp(1),!
 SET ^EEN(a,b,id)=pe
 QUIT
consultas ; respostas completas da API, como o site as recebe
 NEW a,b,id,p,i,httpargs,httprsp
 DO PEDE("clientes","","list^APICLI"),PEDE("clientes","nome=plast;limite=7","list^APICLI")
 DO PEDE("produtos","","list^APIPRD"),PEDE("produtos","nome=tinta;limite=5","list^APIPRD")
 DO PEDE("fatores","ultimas=20","list^APIFAT")
 FOR p="limite=2000","limite=2000;desc=1","abertos=1","desc=1;limite=30","estado=8;limite=8;desc=1;idmax=5000","estado=0","cliente=5881" DO PEDE("encomendas",p,"list^APIEEN")
 FOR p="ini=1;fim=0","ini=5;fim=20","ini=22;fim=0" DO PEDE("dcp",p,"list^APIDCP")
 FOR p="dini=2000-01-01;dfim=2030-12-31","dini=2026-03-01;dfim=2026-05-15" DO PEDE("relatorio",p,"rj^APIRELHTML")
 DO PEDE("orcamento","i1cod=SBNI5;i1qtd=150;i1l=30;i1c=40;i1e=0.01;i1tinta=309;i2cod=SAN;i2qtd=0;i2l=20;i2c=30;i2e=0.008","calc^APIORC")
 FOR id=0:1:8200 DO PEDE("cliente","id="_id,"buscar^APICLI")
 FOR id=1:1:9100 DO PEDE("detalhe","id="_id,"detalhe^APIEEN"),PEDE("guiaserv","id="_id,"buscar^APIGSM"),PEDE("produto","id="_id,"buscar^APIPRD")
 QUIT
PEDE(nome,args,rot) NEW i,httpargs,httprsp,x
 FOR i=1:1:$LENGTH(args,";") SET x=$PIECE(args,";",i) IF x'="" SET httpargs($PIECE(x,"=",1))=$PIECE(x,"=",2)
 DO @rot WRITE nome,"|",args,"|",httprsp(1),!
 QUIT
guia ;
 DO ID("GUI") QUIT
GUI NEW httpargs,httprsp,v,p,k
 FOR v=1:1:6 DO
 . SET p=$PIECE("60;2;N;0;0;0/70.5;2.5;L;50;1;12/33;0;F;35;1;5/100;0;N;0;0;0/45.25;1.75;L;20;0;1/0;3;N;0;1;0","/",v)
 . KILL httpargs,httprsp SET httpargs("id")=id,httpargs("poliid")=453,httpargs("mistid")=301,httpargs("pigid")=+$ZTRNLNM("PIGMENTO")
 . SET httpargs("dpe")="2026-12-31",httpargs("polipct")=$PIECE(p,";",1),httpargs("pigpct")=$PIECE(p,";",2)
 . SET httpargs("sanfonatipo")=$PIECE(p,";",3),httpargs("sanfonamm")=$PIECE(p,";",4),httpargs("larguradupla")=$PIECE(p,";",5),httpargs("cintados")=$PIECE(p,";",6)
 . IF v=6 SET httpargs("modopeso")="manual",httpargs("polipesokg")=12.3455,httpargs("mistpesokg")=0.0005,httpargs("pigpesokg")=7.0004
 . DO salvar^APIGSM IF httprsp(1)'["ok" WRITE "guia|",id,";",p,"|ERRO ",httprsp(1),! QUIT
 . SET k=^GSM(id\336,id\4,id) DO buscar^APIGSM
 . WRITE "guia|",id,";",v,";",+$ZTRNLNM("PIGMENTO"),";",p,"|",k,"|",$PIECE($PIECE(httprsp(1),"""larguraDupla"":",2),",",1),";",+$PIECE(httprsp(1),"""pesoMetroGramas"":",2),!
 QUIT
consumo ;
 NEW n SET n=0 DO ID("CON") QUIT
CON NEW httpargs,httprsp,v,pid,q,antes,dep
 SET est=+$PIECE(^EEN(a,b,id),"^",26) IF est>5,id#50 QUIT
 FOR v=1:1:4 DO
 . SET pid=$PIECE("453,301,3,231",",",v),q=$PIECE("1.2345,0.5,999999,0.0004",",",v)
 . SET antes=+$PIECE(^EPR(pid\336,pid\4,pid),"^",18)
 . KILL httpargs,httprsp SET httpargs("id")=id,httpargs("produtoid")=pid,httpargs("tipo")=$SELECT(id#3=0:4,1:2),httpargs("quantidade")=q,httpargs("data")="2026-12-21"
 . DO lancar^APICONS SET dep=+$PIECE(^EPR(pid\336,pid\4,pid),"^",18)
 . WRITE "consumo|",id,";",est,";",pid,";",httpargs("tipo"),";",q,";",antes,"|",dep,"|",httprsp(1),!
 QUIT
orcamento ;
 NEW cod,q,l,pig,tin,httpargs,httprsp,DMY,DAT,AS
 SET DMY=$ZDATE($HOROLOG,"DD/MM/YY") DO ^DS WRITE "fatorhoje|",AS,"|",+$GET(^EIN(AS)),!
 FOR cod="SBN","SAN","SPN","SBP","SBNI1","SBNI2","SAPI3","SPPI4","SBNI5","SBNI6","SBNI7","SBNI4+4","SLBNI4","XZ","S" FOR q=0,1,87.5,120,1333.333 FOR l=10,19.5,33.33,120 FOR pig=0,+$ZTRNLNM("PIGMENTO"),99999 FOR tin=0,309 DO
 . WRITE "orcamento|",cod,";",q,";",l,";",pig,";",tin,"|",$$CALCITEM^ORCSAC(q,cod,l,50,0.01,pig,tin),"|",$FNUMBER(+$$CALCITEM^ORCSAC(q,cod,l,50,0.01,pig,tin),"",2),";",$FNUMBER(+$PIECE($$CALCITEM^ORCSAC(q,cod,l,50,0.01,pig,tin),"^",2),"",2),!
 QUIT
