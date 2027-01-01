#include <iostream>
#include <map>
#include <fstream>
#include <string>
#include <vector>
#include <set>
#include <algorithm>
#include <ctime>
#include <cstring>
using namespace std;
struct A{double v[4];int ids[4];};
struct Item{int j,s,c; A a;};
int tbl[128][128][32];
vector<Item> slots[5];
using V=vector<A>;
bool dom(const A&a,const A&b,int d){return a.v[0]>=b.v[0] && a.v[1]>=b.v[1] && a.v[2]>=b.v[2] && (d==3||a.v[3]>=b.v[3]);}
// Descending first axis. Each Fenwick node holds the frontier of axes 3 and 4.
void skyline(V&v,int d){
 sort(v.begin(),v.end(),[](const A&a,const A&b){for(int k=0;k<4;k++)if(a.v[k]!=b.v[k])return a.v[k]>b.v[k];return false;});
 if(v.size()>240){
  vector<double> keys;keys.reserve(v.size());for(auto&a:v)keys.push_back(-a.v[1]);
  sort(keys.begin(),keys.end());keys.erase(unique(keys.begin(),keys.end()),keys.end());
  int N=keys.size(),n=0;
  vector<map<double,double>> tree(N+1);
  vector<double> atk(N+1,-1);
  for(auto&a:v){
   int t=lower_bound(keys.begin(),keys.end(),-a.v[1])-keys.begin()+1;
   double x=a.v[2],y=a.v[3];bool lose=false;
   for(int i=t;i;i-=i&-i){
    if(atk[i]<x)continue;
    if(d==3){lose=true;break;}
    auto it=tree[i].lower_bound(x);if(it!=tree[i].end()&&it->second>=y){lose=true;break;}
   }
   if(lose)continue;
   for(int i=t;i<=N;i+=i&-i){
    atk[i]=max(atk[i],x);
    if(d==3)continue;
    auto &m=tree[i];auto it=m.lower_bound(x);
    if(it!=m.end()&&it->second>=y)continue;
    while(it!=m.begin()&&prev(it)->second<=y)m.erase(prev(it));
    m[x]=y;
   }
   v[n++]=a;
  }
  v.resize(n);return;
 }
 int n=0;for(auto &a:v){bool lose=false;for(int j=0;j<n;j++)if(dom(v[j],a,d)){lose=true;break;}if(!lose)v[n++]=a;}v.resize(n);
}
int main(){
 ios::sync_with_stdio(false);cin.tie(nullptr);
 auto &in=cin;auto &out=cout;
 int n,required; if(!(in>>required>>n)||required<0||required>=128||n<5||n>5000)return 1;
 while(n--){int i;Item t{};in>>i>>t.j>>t.s>>t.c;if(!in||i<0||i>=5||t.s<0||t.s>=128||t.c<0||t.c>=16)return 1;for(auto&x:t.a.v)if(!(in>>x))return 1;slots[i].push_back(t);}
 int l,r,c,h,id;memset(tbl,-1,sizeof(tbl));while(in>>l>>r>>c>>h>>id){if(l<0||l>=128||r<0||r>=128||c<0||c>=16||h<0||h>=16)return 1;tbl[l][r][c+h]=id;}
 for(int p=0;p<5;p++){
  map<string,V> dp;dp[string(1,0)].push_back(A{});
  for(int k:{4,2,3,0,1})if(k!=p){
   map<string,V> tmp;
   for(auto&[key,v]:dp)for(auto&t:slots[k]){
    string q=key;if(q[0]+t.c>=32)return 1;q[0]+=t.c;q.push_back(t.s);sort(q.begin()+1,q.end());
    auto &z=tmp[q];if(z.size()+v.size()>3000000)return 2;
    for(auto a:v){for(int j=0;j<4;j++)a.v[j]+=t.a.v[j];a.ids[key.size()-1]=t.j;z.push_back(a);}
   }
   dp.swap(tmp);
   // Drop a conditional fourth coordinate once four matching pieces are impossible.
   for(auto&[q,v]:dp){
    int remaining=6-int(q.size());
    bool skip=required && count(q.begin()+1,q.end(),required)+remaining<4;
    skyline(v,skip?3:4);
   }
  }
  set<pair<int,int>> done;
  for(auto&t:slots[p])if(done.emplace(t.s,t.c).second){
   map<int,V> b;set<int> needed;
   for(auto&[q,v]:dp){
    string a=q.substr(1);a.push_back(t.s);sort(a.begin(),a.end());l=r=0;
    for(int i=1;i<5;i++)if(a[i]&&a[i]==a[i-1]){l=r;r=a[i++];}
    int m=tbl[l][r][q[0]+t.c];if(m<0)return 1;
    if(required && l==required && r==required)needed.insert(m);
    auto&z=b[m];z.insert(z.end(),v.begin(),v.end());
   }
   for(auto&[m,v]:b){
    skyline(v,required&&!needed.count(m)?3:4);
    out<<p<<' '<<t.s<<' '<<t.c<<' '<<m<<' '<<v.size()<<'\n';
    for(auto&a:v)out<<a.ids[0]<<' '<<a.ids[1]<<' '<<a.ids[2]<<' '<<a.ids[3]<<'\n';
   }
  }
 }
}
