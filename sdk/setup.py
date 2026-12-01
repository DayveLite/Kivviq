from setuptools import setup, find_packages

# Read version from VERSION file at root
import os

version = "0.2.0"
version_file = os.path.join(
    os.path.dirname(__file__), "..", "VERSION"
)
if os.path.exists(version_file):
    with open(version_file) as f:
        version = f.read().strip()

# Read long description from README
readme_path = os.path.join(os.path.dirname(__file__), "README.md")
long_description = ""
if os.path.exists(readme_path):
    with open(readme_path, encoding="utf-8") as f:
        long_description = f.read()

setup(
    name="kivviq",
    version=version,
    description="Execution observability for AI agents",
    long_description=long_description,
    long_description_content_type="text/markdown",
    author="David Adebiyi Adewale",
    author_email="adebiyidavid595@gmail.com",
    packages=find_packages(exclude=["tests", "tests.*"]),
    python_requires=">=3.9",
    install_requires=[
        "requests>=2.31.0",
        "python-dotenv>=1.0.0",
    ],
    extras_require={
        # pip install kivviq[openai]
        "openai": [
            "openai>=1.0.0",
        ],
        # pip install kivviq[anthropic]
        "anthropic": [
            "anthropic>=0.30.0",
        ],
        # pip install kivviq[gemini]
        "gemini": [
            "google-genai>=1.0.0",
        ],
        # pip install kivviq[mistral]
        "mistral": [
            "mistralai>=1.0.0",
        ],
        # pip install kivviq[ollama]
        "ollama": [
            "ollama>=0.3.0",
        ],
        # pip install kivviq[bedrock]
        "bedrock": [
            "boto3>=1.34.0",
        ],
        # pip install kivviq[langchain]
        "langchain": [
            "langchain-core>=0.2.0",
        ],
        # pip install kivviq[all]
        "all": [
            "openai>=1.0.0",
            "anthropic>=0.30.0",
            "google-genai>=1.0.0",
            "mistralai>=1.0.0",
            "ollama>=0.3.0",
            "boto3>=1.34.0",
            "langchain-core>=0.2.0",
        ],
        # pip install kivviq[dev]
        "dev": [
            "pytest>=7.4.0",
            "pytest-cov>=4.1.0",
            "openai>=1.0.0",
        ],
    },
    classifiers=[
        "Development Status :: 3 - Alpha",
        "Intended Audience :: Developers",
        "Programming Language :: Python :: 3.9",
        "Programming Language :: Python :: 3.10",
        "Programming Language :: Python :: 3.11",
        "Programming Language :: Python :: 3.12",
        "Programming Language :: Python :: 3.13",
        "Topic :: Software Development :: Libraries :: Python Modules",
        "Topic :: System :: Monitoring",
    ],
    project_urls={
        "Homepage": "https://kivviq.vercel.app",
        "Source": "https://github.com/DayveLite/Kivviq",
        "Issues": "https://github.com/DayveLite/Kivviq/issues",
    },
    keywords=[
        "ai", "agents", "observability", "tracing", "llm", "debugging",
        "openai", "anthropic", "gemini", "mistral", "ollama", "bedrock",
        "langchain",
    ],
)