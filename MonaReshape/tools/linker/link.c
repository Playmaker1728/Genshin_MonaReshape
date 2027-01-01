#include <windows.h>
#include <process.h>
#include <stdlib.h>
int wmain(int n,wchar_t **a){
 wchar_t **args=calloc(n+3,sizeof(wchar_t*));
 args[0]=L"python.exe";
 args[1]=L"link.py";
 wchar_t file[4096];GetModuleFileNameW(NULL,file,4096);
 wcscpy(wcsrchr(file,92)+1,L"link.py");args[1]=file;
 for(int i=1;i<n;i++)args[i+1]=a[i];
 return _wspawnvp(_P_WAIT,args[0],args);
}
