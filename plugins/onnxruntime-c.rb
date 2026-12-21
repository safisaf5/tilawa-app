# The onnxruntime-c pod's own archive URL (download.onnxruntime.ai) is dead, so the Podfile takes the pod from
# onnxruntime-c.podspec.json, pinned by sha256 to the unmodified upstream 1.24.3 archive. This fetches that archive from
# the first mirror that serves the pinned bytes, keeps it in a local cache (so later installs run offline), and hands
# CocoaPods a spec that points at the verified file. Any mismatch stops `pod install` with what to do about it.
# See docs/sdk-findings.md, issue 3.
require 'digest'
require 'fileutils'
require 'json'

module OnnxruntimeC
  SPEC = File.expand_path('onnxruntime-c.podspec.json', __dir__)
  # Tilawa's own copy of the upstream archive first, then two independent re-hosts; all serve the same bytes.
  MIRRORS = [
    'https://github.com/yazinsai/tilawa/releases/download/deps-onnxruntime-c-1.24.3/pod-archive-onnxruntime-c-1.24.3.zip',
    'https://github.com/a-ghorbani/pocketpal-ai/releases/download/deps-onnxruntime-c-1.24.3/pod-archive-onnxruntime-c-1.24.3.zip',
    'https://github.com/cnwxi/epub_tool_rust/releases/download/deps-onnxruntime-c-1.24.3/pod-archive-onnxruntime-c-1.24.3.zip',
  ].freeze

  def self.podspec(build_dir)
    spec = JSON.parse(File.read(SPEC))
    want = spec['source']['sha256']
    zip = File.join(ENV.fetch('TILAWA_ORT_CACHE', File.expand_path('~/Library/Caches/tilawa')), "pod-archive-onnxruntime-c-#{spec['version']}.zip")
    pinned = -> { File.exist?(zip) && Digest::SHA256.file(zip).hexdigest == want }
    tried = []
    unless pinned.call
      FileUtils.mkdir_p(File.dirname(zip))
      MIRRORS.each do |url|
        # Unique per process, so two pod installs sharing the cache never write one partial file.
        part = "#{zip}.#{Process.pid}.part"
        begin
          unless system('curl', '-fsSL', '--retry', '2', '-o', part, url)
            tried << "#{url}: download failed"
            next
          end
          got = Digest::SHA256.file(part).hexdigest
          if got == want
            File.rename(part, zip)
            break
          end
          tried << "#{url}: sha256 #{got}"
        ensure
          File.delete(part) if File.exist?(part)
        end
      end
    end
    unless pinned.call
      raise <<~MSG
        onnxruntime-c #{spec['version']}: no mirror served the pinned archive (sha256 #{want}).
        #{tried.map { |t| "  - #{t}" }.join("\n")}
        The archive must be the unmodified upstream ONNX Runtime build. Find a mirror whose file matches the pin (or put a
        verified copy at #{zip}) and add it to MIRRORS in plugins/onnxruntime-c.rb. Change the pinned sha256 only after
        checking a new archive against upstream. See docs/sdk-findings.md, issue 3.
      MSG
    end
    spec['source'] = { 'http' => "file://#{zip}", 'sha256' => want }
    out = File.join(build_dir, 'onnxruntime-c.podspec.json')
    FileUtils.mkdir_p(build_dir)
    File.write(out, JSON.pretty_generate(spec))
    out
  end
end
