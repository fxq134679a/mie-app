@echo off
chcp 65001 >nul
cd /d D:\A\html\mie-app
set GIT=C:\Users\Administrator\.qoder\bin\git\cmd\git.exe

echo ============================================
echo  只提交「额度不足」小 App 相关文件并推送
echo  不碰 www/ 等主应用改动
echo ============================================
echo.
"%GIT%" add apps/edu/www/index.html apps/edu/ios .github/workflows/edu-build.yml apps/edu/package.json apps/edu/package-lock.json apps/edu/capacitor.config.json
"%GIT%" status --short --branch | findstr /R "^A ^M apps .github"
echo.
set /p CONFIRM=确认提交并推送？(回车=推送, 输入 N 取消)
if /i "%CONFIRM%"=="N" goto :end
"%GIT%" commit -m "新增独立小 App「额度不足」（apps/edu）+ edu-build 出包 workflow"
"%GIT%" -c credential.helper=manager -c http.sslBackend=openssl -c http.sslCAInfo=D:\A\html\mie-app\.git\steamtools-ca.pem push origin main
echo.
echo 推送成功后到 https://github.com/fxq134679a/mie-app/actions
echo 等 Build Edu IPA 跑完（约 10-20 分钟），Artifacts 下载 Edu-unsigned-ipa
echo 里面的 Edu-unsigned.ipa 用 Sideloadly 签名安装即可
echo.
:end
pause
